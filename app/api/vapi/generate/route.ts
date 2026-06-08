import { NextResponse } from "next/server";

import { db } from "@/firebase/admin";
import { getRandomInterviewCover } from "@/lib/utils";

type VapiToolCall = {
  id?: string;
  function?: {
    name?: string;
    arguments?: unknown;
  };
};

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

function getValueFromPaths(source: any, paths: string[][]) {
  for (const path of paths) {
    const value = path.reduce((current, key) => current?.[key], source);

    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function getWebhookUserId(body: any) {
  return (
    getValueFromPaths(body, [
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
      ["message", "call", "customer", "number"],
    ]) || "anonymous_user"
  );
}

function getVapiCallId(body: any) {
  return getValueFromPaths(body, [
    ["message", "call", "id"],
    ["message", "artifact", "variables", "call", "id"],
    ["message", "artifact", "variableValues", "call", "id"],
  ]);
}

function getToolCallsFromMessage(message: any): VapiToolCall[] {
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

export async function POST(req: Request) {
  console.log("Vapi webhook hit");

  try {
    const body = await req.json();
    const { message } = body;

    const toolCalls = getToolCallsFromMessage(message);
    const webhookUserId = getWebhookUserId(body);
    const vapiCallId = getVapiCallId(body);
    const vapiToolCallId = toolCalls[0]?.id;

    if (toolCalls.length > 0) {
      console.log("Processing saveInterviewCriteria tool call");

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

      const existingInterviewId = await getExistingInterviewId({
        generationKey,
        userId: webhookUserId,
        vapiCallId,
        vapiToolCallId,
      });

      if (existingInterviewId) {
        const results = buildToolCallResults(toolCalls, existingInterviewId);

        return NextResponse.json({ results }, { status: 200 });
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

      const docRef = await db.collection("interviews").add(interviewPayload);
      const results = buildToolCallResults(toolCalls, docRef.id);

      console.log(`Saved generated interview: ${docRef.id}`);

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
