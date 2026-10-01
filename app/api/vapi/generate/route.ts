import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";

import { db } from "@/firebase/admin";
import { getRandomInterviewCover } from "@/lib/utils";
import { verifyVapiUserToken } from "@/lib/vapi-auth";

type VapiToolCall = {
  id?: string;
  function?: {
    name?: string;
    arguments?: unknown;
  };
};

interface VapiMessage {
  type?: string;
  toolCallList?: VapiToolCall[];
  toolCalls?: VapiToolCall[];
  functionCall?: { id?: string; name?: string; parameters?: unknown; arguments?: unknown };
  artifact?: {
    messages?: { toolCalls?: VapiToolCall[]; tool_calls?: VapiToolCall[] }[];
    messagesOpenAIFormatted?: { toolCalls?: VapiToolCall[]; tool_calls?: VapiToolCall[] }[];
  };
}

function normalizeTechStack(value: unknown) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

function normalizeKeyPart(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function normalizeInterviewType(value: unknown) {
  const normalizedType = normalizeKeyPart(value);

  if (normalizedType.includes("behav")) return "Behavioral";
  if (normalizedType.includes("mix")) return "Mixed";

  return "Technical";
}

function getGenerationKey(params: {
  userId?: string;
  role: unknown;
  level: unknown;
  interviewType: unknown;
  techStack: unknown;
}) {
  const normalizedTechStack = normalizeTechStack(params.techStack)
    .map(normalizeKeyPart)
    .sort()
    .join(",");

  return [
    normalizeKeyPart(params.userId),
    normalizeKeyPart(params.role),
    normalizeKeyPart(params.level),
    normalizeInterviewType(params.interviewType).toLowerCase(),
    normalizedTechStack,
  ].join("|");
}

function parseParameters(value: unknown): Record<string, unknown> {
  if (!value) return {};

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);

      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  return typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function getStringParam(
  params: Record<string, unknown>,
  keys: string[],
  fallback = ""
) {
  for (const key of keys) {
    const value = params[key];

    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }

  return fallback;
}

function getValueFromPaths(source: unknown, paths: string[][]) {
  for (const path of paths) {
    const value = path.reduce<unknown>((current, key) =>
      current && typeof current === "object" ? (current as Record<string, unknown>)[key] : undefined, source);

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function getWebhookUserId(body: unknown) {
  return getValueFromPaths(body, [
    ["metadata", "userId"],
    ["metadata", "userid"],
    ["message", "metadata", "userId"],
    ["message", "metadata", "userid"],
    ["message", "call", "metadata", "userId"],
    ["message", "call", "metadata", "userid"],
    ["message", "call", "assistantOverrides", "metadata", "userId"],
    ["message", "call", "assistantOverrides", "metadata", "userid"],
    ["message", "call", "assistantOverrides", "variableValues", "userId"],
    ["message", "call", "assistantOverrides", "variableValues", "userid"],
    ["message", "assistant", "metadata", "userId"],
    ["message", "assistant", "metadata", "userid"],
    ["message", "assistant", "variableValues", "userId"],
    ["message", "assistant", "variableValues", "userid"],
    ["message", "artifact", "variables", "userId"],
    ["message", "artifact", "variables", "userid"],
    ["message", "artifact", "variableValues", "userId"],
    ["message", "artifact", "variableValues", "userid"],
  ]);
}

function getWebhookAuthToken(body: unknown) {
  return getValueFromPaths(body, [
    ["metadata", "vapiAuthToken"],
    ["message", "metadata", "vapiAuthToken"],
    ["message", "call", "metadata", "vapiAuthToken"],
    ["message", "call", "assistantOverrides", "metadata", "vapiAuthToken"],
    [
      "message",
      "call",
      "assistantOverrides",
      "variableValues",
      "vapiAuthToken",
    ],
    ["message", "assistant", "metadata", "vapiAuthToken"],
    ["message", "assistant", "variableValues", "vapiAuthToken"],
    ["message", "artifact", "variables", "vapiAuthToken"],
    ["message", "artifact", "variableValues", "vapiAuthToken"],
  ]);
}

function isValidWebhookCredential(req: Request) {
  const expectedSecret = process.env.VAPI_WEBHOOK_SECRET?.trim();
  if (!expectedSecret) return false;

  const authorization = req.headers.get("authorization");
  const bearerToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const providedSecret =
    bearerToken || req.headers.get("x-vapi-secret")?.trim();

  if (!providedSecret) return false;

  const expectedBuffer = Buffer.from(expectedSecret);
  const providedBuffer = Buffer.from(providedSecret);

  return (
    expectedBuffer.length === providedBuffer.length &&
    timingSafeEqual(expectedBuffer, providedBuffer)
  );
}

function getVapiCallId(body: unknown) {
  return getValueFromPaths(body, [
    ["message", "call", "id"],
    ["message", "artifact", "variables", "call", "id"],
    ["message", "artifact", "variableValues", "call", "id"],
  ]);
}

function getToolCallsFromMessage(message: VapiMessage | undefined): VapiToolCall[] {
  const toolCalls: VapiToolCall[] = [
    ...(Array.isArray(message?.toolCallList) ? message.toolCallList : []),
    ...(Array.isArray(message?.toolCalls) ? message.toolCalls : []),
  ];

  if (message?.functionCall) {
    toolCalls.push({
      id: message.functionCall.id,
      function: {
        name: message.functionCall.name,
        arguments:
          message.functionCall.parameters ?? message.functionCall.arguments,
      },
    });
  }

  const artifactMessages = Array.isArray(message?.artifact?.messages)
    ? message.artifact.messages
    : [];
  const formattedArtifactMessages = Array.isArray(
    message?.artifact?.messagesOpenAIFormatted
  )
    ? message.artifact.messagesOpenAIFormatted
    : [];

  [...artifactMessages, ...formattedArtifactMessages].forEach(
    (artifactMessage) => {
      if (Array.isArray(artifactMessage?.toolCalls)) {
        toolCalls.push(...artifactMessage.toolCalls);
      }

      if (Array.isArray(artifactMessage?.tool_calls)) {
        toolCalls.push(...artifactMessage.tool_calls);
      }
    }
  );

  const seenToolCalls = new Set<string>();

  return toolCalls
    .filter(
      (toolCall) => toolCall?.function?.name === "saveInterviewCriteria"
    )
    .filter((toolCall) => {
      const key =
        toolCall.id ||
        `${toolCall.function?.name}:${JSON.stringify(
          toolCall.function?.arguments
        )}`;

      if (seenToolCalls.has(key)) return false;

      seenToolCalls.add(key);
      return true;
    });
}

function getCriteriaFromToolCalls(toolCalls: VapiToolCall[]) {
  const params = toolCalls.reduce<Record<string, unknown>>(
    (criteria, toolCall) => ({
      ...criteria,
      ...parseParameters(toolCall.function?.arguments),
    }),
    {}
  );

  return {
    targetRole: getStringParam(params, ["targetRole", "role", "jobRole"]),
    experienceLevel: getStringParam(
      params,
      ["experienceLevel", "level", "seniority"],
      "Mid"
    ),
    interviewType: normalizeInterviewType(
      params.interviewType ?? params.questionType ?? params.type
    ),
    techStack: normalizeTechStack(params.techStack ?? params.techstack),
  };
}

function buildInterviewQuestions(
  targetRole: string,
  experienceLevel: string,
  interviewType: string,
  techStack: string[]
) {
  const roleLabel = targetRole.trim() || "the role";
  const techLabel =
    techStack.length > 0 ? techStack.join(", ") : "your main tools";

  if (interviewType === "Behavioral") {
    return [
      `Tell me about your experience as a ${roleLabel}.`,
      `Describe a time you handled a difficult situation on a team.`,
      `Tell me about a project where you had to learn something quickly.`,
      `Describe a time you received feedback and how you responded.`,
      `Why are you a good fit for this ${roleLabel} position?`,
    ];
  }

  if (interviewType === "Mixed") {
    return [
      `Tell me about your experience as a ${roleLabel}.`,
      `How have you used ${techLabel} in a real project?`,
      `Describe a challenge you solved with ${techLabel}.`,
      `Tell me about a time you worked through a conflict or blocker.`,
      `Why are you a good fit for this ${roleLabel} position?`,
    ];
  }

  return [
    `Tell me about your experience as a ${roleLabel}.`,
    `What does a strong ${experienceLevel.toLowerCase()} candidate need to know for a ${roleLabel} role?`,
    `How have you used ${techLabel} in a real project?`,
    `Describe a challenge you solved with ${techLabel}.`,
    `Why are you a good fit for this ${roleLabel} position?`,
  ];
}

function buildToolCallResults(
  toolCalls: VapiToolCall[] | undefined,
  savedInterviewId: string
) {
  if (!toolCalls || toolCalls.length === 0) {
    return [
      {
        toolCallId: "saveInterviewCriteria",
        result: {
          success: true,
          interviewId: savedInterviewId,
        },
      },
    ];
  }

  return toolCalls.map((toolCall) => ({
    toolCallId:
      toolCall.id || toolCall.function?.name || "saveInterviewCriteria",
    result: {
      success: true,
      interviewId: savedInterviewId,
    },
  }));
}

function getInterviewGenerationRequestId(params: {
  generationKey: string;
  userId: string;
  vapiCallId?: string;
  vapiToolCallId?: string;
}) {
  const tenMinuteBucket = Math.floor(Date.now() / (10 * 60 * 1000));
  const source = params.vapiCallId
    ? `vapi-call:${params.userId}:${params.vapiCallId}`
    : params.vapiToolCallId
    ? `vapi-tool-call:${params.userId}:${params.vapiToolCallId}`
    : `generation:${params.userId}:${params.generationKey}:${tenMinuteBucket}`;

  return createHash("sha256").update(source).digest("hex");
}

async function getExistingInterviewId(params: {
  generationKey?: string;
  userId?: string;
  vapiCallId?: string;
  vapiToolCallId?: string;
}) {
  const { generationKey, userId, vapiCallId, vapiToolCallId } = params;

  if (vapiToolCallId) {
    const existingByToolCall = await db
      .collection("interviews")
      .where("userId", "==", userId)
      .where("vapiToolCallId", "==", vapiToolCallId)
      .limit(1)
      .get();

    if (!existingByToolCall.empty) {
      return existingByToolCall.docs[0].id;
    }
  }

  if (vapiCallId) {
    const existingByCall = await db
      .collection("interviews")
      .where("userId", "==", userId)
      .where("vapiCallId", "==", vapiCallId)
      .limit(1)
      .get();

    if (!existingByCall.empty) {
      return existingByCall.docs[0].id;
    }
  }

  if (generationKey && userId) {
    const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
    const userInterviews = await db
      .collection("interviews")
      .where("userId", "==", userId)
      .get();

    const recentDuplicate = userInterviews.docs.find((doc) => {
      const interview = doc.data();
      const createdAt = new Date(interview.createdAt ?? 0).getTime();

      if (Number.isNaN(createdAt) || createdAt < tenMinutesAgo) {
        return false;
      }

      const existingGenerationKey =
        interview.generationKey ||
        getGenerationKey({
          userId: interview.userId,
          role: interview.role,
          level: interview.level,
          interviewType: interview.type,
          techStack: interview.techstack,
        });

      return existingGenerationKey === generationKey;
    });

    if (recentDuplicate) {
      return recentDuplicate.id;
    }
  }

  return null;
}

async function saveGeneratedInterviewOnce(params: {
  interviewPayload: Record<string, unknown>;
  generationKey: string;
  userId: string;
  vapiCallId?: string;
  vapiToolCallId?: string;
}) {
  const existingInterviewId = await getExistingInterviewId({
    generationKey: params.generationKey,
    userId: params.userId,
    vapiCallId: params.vapiCallId,
    vapiToolCallId: params.vapiToolCallId,
  });

  if (existingInterviewId) {
    return { interviewId: existingInterviewId, created: false };
  }

  const requestId = getInterviewGenerationRequestId({
    generationKey: params.generationKey,
    userId: params.userId,
    vapiCallId: params.vapiCallId,
    vapiToolCallId: params.vapiToolCallId,
  });

  return db.runTransaction(async (transaction) => {
    const requestRef = db
      .collection("interviewGenerationRequests")
      .doc(requestId);
    const requestDoc = await transaction.get(requestRef);
    const lockedInterviewId = requestDoc.data()?.interviewId;

    if (requestDoc.exists && typeof lockedInterviewId === "string") {
      return { interviewId: lockedInterviewId, created: false };
    }

    const interviewRef = db.collection("interviews").doc();

    transaction.set(interviewRef, {
      ...params.interviewPayload,
      generationRequestId: requestId,
    });
    transaction.set(requestRef, {
      interviewId: interviewRef.id,
      generationKey: params.generationKey,
      userId: params.userId,
      createdAt: new Date().toISOString(),
      ...(params.vapiCallId ? { vapiCallId: params.vapiCallId } : {}),
      ...(params.vapiToolCallId
        ? { vapiToolCallId: params.vapiToolCallId }
        : {}),
    });

    return { interviewId: interviewRef.id, created: true };
  });
}

export async function POST(req: Request) {
  console.log("Vapi webhook hit");

  try {
    if (!process.env.VAPI_WEBHOOK_SECRET?.trim()) {
      console.error("VAPI_WEBHOOK_SECRET is not configured");
      return NextResponse.json(
        { error: "Webhook authentication is not configured" },
        { status: 500 }
      );
    }

    if (!isValidWebhookCredential(req)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const { message } = body;

    const toolCalls = getToolCallsFromMessage(message);
    const claimedUserId = getWebhookUserId(body);
    let authenticatedUserId: string | null;

    try {
      authenticatedUserId = verifyVapiUserToken(getWebhookAuthToken(body));
    } catch (error) {
      console.error("VAPI_USER_TOKEN_SECRET is not configured", error);
      return NextResponse.json(
        { error: "User authorization is not configured" },
        { status: 500 }
      );
    }
    const vapiCallId = getVapiCallId(body);
    const vapiToolCallId = toolCalls[0]?.id;

    if (toolCalls.length > 0) {
      console.log("Processing saveInterviewCriteria tool call");

      if (!authenticatedUserId) {
        return NextResponse.json(
          { error: "Missing or invalid user authorization" },
          { status: 401 }
        );
      }

      if (claimedUserId && claimedUserId !== authenticatedUserId) {
        return NextResponse.json(
          { error: "User authorization does not match the request" },
          { status: 403 }
        );
      }

      const userRecord = await db
        .collection("users")
        .doc(authenticatedUserId)
        .get();

      if (!userRecord.exists) {
        return NextResponse.json(
          { error: "Associated user was not found" },
          { status: 403 }
        );
      }

      const webhookUserId = authenticatedUserId;

      const { targetRole, experienceLevel, interviewType, techStack } =
        getCriteriaFromToolCalls(toolCalls);
      const generationKey = getGenerationKey({
        userId: webhookUserId,
        role: targetRole,
        level: experienceLevel,
        interviewType,
        techStack,
      });

      if (!targetRole) {
        console.error("Missing targetRole in Vapi payload.");
        return NextResponse.json(
          { error: "Missing interview criteria" },
          { status: 400 }
        );
      }

      const generatedQuestions = buildInterviewQuestions(
        targetRole,
        experienceLevel,
        interviewType,
        techStack
      );

      const interviewPayload = {
        role: targetRole,
        level: experienceLevel,
        type: interviewType,
        techstack: techStack,
        questions: generatedQuestions,
        userId: webhookUserId,
        finalized: true,
        coverImage: getRandomInterviewCover(),
        createdAt: new Date().toISOString(),
        generationKey,
        ...(vapiCallId ? { vapiCallId } : {}),
        ...(vapiToolCallId ? { vapiToolCallId } : {}),
      };

      const savedInterview = await saveGeneratedInterviewOnce({
        interviewPayload,
        generationKey,
        userId: webhookUserId,
        vapiCallId,
        vapiToolCallId,
      });
      const results = buildToolCallResults(
        toolCalls,
        savedInterview.interviewId
      );

      console.log(
        savedInterview.created
          ? `Saved generated interview: ${savedInterview.interviewId}`
          : `Skipped duplicate generated interview: ${savedInterview.interviewId}`
      );

      return NextResponse.json({ results }, { status: 200 });
    }

    if (message?.type === "end-of-call-report") {
      return NextResponse.json(
        { status: "End of call logged" },
        { status: 200 }
      );
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("Webhook error context:", error);
    return NextResponse.json(
      { error: "Internal processing crash" },
      { status: 500 }
    );
  }
}
