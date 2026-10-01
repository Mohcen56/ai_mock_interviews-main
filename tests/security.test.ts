import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

const mocks = vi.hoisted(() => ({
  currentUser: vi.fn(), verifyIdToken: vi.fn(), generateObject: vi.fn(),
  records: new Map<string, Record<string, unknown>>(),
  filters: [] as [string, unknown][], counter: 0,
}));

vi.mock("@/firebase/admin", () => {
  function doc(collection: string, id = `record-${++mocks.counter}`) {
    const key = `${collection}/${id}`;
    return { id, key,
      get: async () => ({ id, exists: mocks.records.has(key), data: () => mocks.records.get(key) }),
      set: async (data: Record<string, unknown>) => { mocks.records.set(key, data); },
      create: async (data: Record<string, unknown>) => {
        if (mocks.records.has(key)) throw new Error("Already exists");
        mocks.records.set(key, data);
      },
    };
  }
  function collection(name: string) {
    const filters: [string, unknown][] = [];
    const query = {
      doc: (id?: string) => doc(name, id),
      where: (field: string, _op: string, value: unknown) => { filters.push([field, value]); mocks.filters.push([field, value]); return query; },
      limit: () => query,
      get: async () => {
        const docs = [...mocks.records.entries()]
          .filter(([key, data]) => key.startsWith(`${name}/`) && filters.every(([field, value]) => data[field] === value))
          .map(([key, data]) => ({ id: key.split("/")[1], exists: true, data: () => data }));
        return { docs, empty: docs.length === 0 };
      },
    };
    return query;
  }
  let transactionQueue = Promise.resolve();
  return {
    auth: { verifyIdToken: mocks.verifyIdToken },
    db: { collection, runTransaction: (callback: (transaction: unknown) => Promise<unknown>) => {
      const result = transactionQueue.then(() => callback({
        get: (ref: ReturnType<typeof doc>) => ref.get(),
        set: (ref: ReturnType<typeof doc>, data: Record<string, unknown>) => ref.set(data),
      }));
      transactionQueue = result.then(() => undefined, () => undefined);
      return result;
    } },
  };
});
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("ai", () => ({ generateObject: mocks.generateObject }));
vi.mock("@ai-sdk/google", () => ({ google: vi.fn() }));
vi.mock("@/lib/actions/auth.action", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/actions/auth.action")>();
  return { ...original, getCurrentUser: mocks.currentUser };
});

import { POST } from "@/app/api/vapi/generate/route";
import { createVapiUserToken, verifyVapiUserToken } from "@/lib/vapi-auth";
import { signUp } from "@/lib/actions/auth.action";
import { createFeedback, getUserProfileStats, getFeedbackByInterviewId } from "@/lib/actions/general.action";
import { isScoredFeedback } from "@/lib/feedback-status";

beforeEach(() => {
  vi.clearAllMocks(); mocks.records.clear(); mocks.filters = []; mocks.counter = 0;
  process.env.VAPI_WEBHOOK_SECRET = "test-webhook-secret";
  process.env.VAPI_USER_TOKEN_SECRET = "test-user-secret";
  mocks.currentUser.mockResolvedValue({ id: "alice", name: "Alice" });
  mocks.records.set("users/alice", { name: "Alice" });
});

function request(userId = "alice", credential = "test-webhook-secret", token = createVapiUserToken(userId)) {
  return new Request("http://localhost/api/vapi/generate", {
    method: "POST", headers: { authorization: `Bearer ${credential}`, "content-type": "application/json" },
    body: JSON.stringify({ metadata: { userId, vapiAuthToken: token }, message: {
      call: { id: "same-call" }, toolCallList: [{ id: "same-tool", function: { name: "saveInterviewCriteria", arguments: { targetRole: "Frontend Developer", techStack: "React" } } }],
    } }),
  });
}

describe("webhook authorization and retries", () => {
  it("rejects missing or invalid credentials without writes", async () => {
    expect((await POST(request("alice", "wrong"))).status).toBe(401);
    expect((await POST(request("alice", "test-webhook-secret", "invalid"))).status).toBe(401);
    expect(mocks.records.size).toBe(1);
  });
  it("rejects an identity mismatch", async () => {
    expect((await POST(request("bob", "test-webhook-secret", createVapiUserToken("alice")))).status).toBe(403);
  });
  it("creates one interview for simultaneous retries", async () => {
    const responses = await Promise.all(Array.from({ length: 8 }, () => POST(request())));
    expect(responses.every((response) => response.status === 200)).toBe(true);
    const bodies = await Promise.all(responses.map((response) => response.json()));
    expect(new Set(bodies.map((body) => body.results[0].result.interviewId)).size).toBe(1);
    expect([...mocks.records.keys()].filter((key) => key.startsWith("interviews/"))).toHaveLength(1);
  });
  it("isolates identical external call IDs between accounts", async () => {
    mocks.records.set("users/bob", { name: "Bob" });
    const alice = await (await POST(request())).json();
    const bob = await (await POST(request("bob"))).json();
    expect(alice.results[0].result.interviewId).not.toBe(bob.results[0].result.interviewId);
  });
  it("rejects tampered and expired user tokens", () => {
    expect(verifyVapiUserToken(`${createVapiUserToken("alice")}x`)).toBeNull();
    const payload = Buffer.from(JSON.stringify({ userId: "alice", expiresAt: 1 })).toString("base64url");
    const signature = createHmac("sha256", "test-user-secret").update(payload).digest("base64url");
    expect(verifyVapiUserToken(`${payload}.${signature}`)).toBeNull();
  });
});

describe("profile ownership", () => {
  it("uses the verified token identity and email", async () => {
    mocks.verifyIdToken.mockResolvedValue({ uid: "verified", email: "verified@example.com" });
    const result = await signUp({ idToken: "token", name: "Verified" });
    expect(result.success).toBe(true);
    expect(mocks.verifyIdToken).toHaveBeenCalledWith("token", true);
    expect(mocks.records.get("users/verified")).toEqual({ name: "Verified", email: "verified@example.com" });
  });
  it("does not create a profile from an invalid token", async () => {
    mocks.verifyIdToken.mockRejectedValue(new Error("Invalid token"));
    expect((await signUp({ idToken: "bad", name: "Imposter" })).success).toBe(false);
    expect(mocks.records.size).toBe(1);
  });
});

describe("feedback correctness and isolation", () => {
  const transcript = [{ role: "user", content: "I would first measure the bottleneck." }];
  beforeEach(() => { mocks.records.set("interviews/interview", { userId: "alice", finalized: false }); });
  it.each([new Error("quota exceeded"), new Error("provider unavailable"), new Error("invalid structured output")])("preserves provider failures as pending without scores: %s", async (error) => {
    mocks.generateObject.mockRejectedValue(error);
    const result = await createFeedback({ interviewId: "interview", userId: "bob", transcript });
    expect(result.success).toBe(true);
    const record = mocks.records.get(`feedback/${result.feedbackId}`);
    expect(record).toMatchObject({ userId: "alice", status: "pending", transcript });
    expect(record).not.toHaveProperty("totalScore");
    expect((await getUserProfileStats("bob")).completedCount).toBe(0);
  });
  it("excludes legacy fabricated scores", () => {
    expect(isScoredFeedback({ totalScore: 80, generatedBy: "fallback" })).toBe(false);
    expect(isScoredFeedback({ totalScore: 80, pending: true })).toBe(false);
    expect(isScoredFeedback({ totalScore: 80 })).toBe(true);
  });
  it("includes successful evaluations in analytics", async () => {
    mocks.generateObject.mockResolvedValue({ object: { totalScore: 75, categoryScores: [], strengths: [], areasForImprovement: [], finalAssessment: "Good" } });
    const result = await createFeedback({ interviewId: "interview", userId: "bob", transcript });
    expect(mocks.records.get(`feedback/${result.feedbackId}`)).toMatchObject({ status: "completed", userId: "alice", totalScore: 75 });
    expect((await getUserProfileStats("bob")).averageScore).toBe(75);
  });
  it("rejects another account's private interview and feedback", async () => {
    mocks.records.set("interviews/interview", { userId: "bob", finalized: false });
    expect((await createFeedback({ interviewId: "interview", userId: "bob", transcript })).success).toBe(false);
    mocks.records.set("feedback/bobs", { userId: "bob", interviewId: "interview", totalScore: 99 });
    expect(await getFeedbackByInterviewId({ interviewId: "interview", userId: "bob" })).toBeNull();
    expect(mocks.generateObject).not.toHaveBeenCalled();
  });
  it("rejects updates to another account's feedback", async () => {
    mocks.records.set("feedback/bobs", { userId: "bob", interviewId: "interview" });
    expect((await createFeedback({ interviewId: "interview", userId: "bob", transcript, feedbackId: "bobs" })).success).toBe(false);
    expect(mocks.generateObject).not.toHaveBeenCalled();
  });
});
