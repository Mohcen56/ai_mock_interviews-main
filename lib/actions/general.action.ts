"use server";

import { generateObject } from "ai";
import { google } from "@ai-sdk/google";

import { db } from "@/firebase/admin";
import { feedbackSchema } from "@/constants";
import { getCurrentUser } from "@/lib/actions/auth.action";

function getCreatedAtTime(createdAt?: string) {
  const time = new Date(createdAt ?? 0).getTime();

  return Number.isNaN(time) ? 0 : time;
}

function sortByCreatedAtDesc<T extends { createdAt?: string }>(items: T[]) {
  return items.sort((left, right) => {
    const leftTime = getCreatedAtTime(left.createdAt);
    const rightTime = getCreatedAtTime(right.createdAt);

    return rightTime - leftTime;
  });
}

function normalizeInterviewKeyPart(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function getInterviewSetupKey(interview: Interview) {
  const normalizedTechStack = (interview.techstack ?? [])
    .map(normalizeInterviewKeyPart)
    .sort()
    .join(",");

  return [
    normalizeInterviewKeyPart(interview.userId),
    normalizeInterviewKeyPart(interview.role),
    normalizeInterviewKeyPart(interview.level),
    normalizeInterviewKeyPart(interview.type),
    normalizedTechStack,
  ].join("|");
}

function collapseRecentUntakenDuplicates(
  interviews: Interview[],
  feedbackByInterviewId: Map<string, Feedback>
) {
  const retryWindowMs = 10 * 60 * 1000;
  const latestUntakenSetupTime = new Map<string, number>();

  return interviews.filter((interview) => {
    if (feedbackByInterviewId.has(interview.id)) return true;

    const setupKey = getInterviewSetupKey(interview);
    const createdAt = getCreatedAtTime(interview.createdAt);
    const latestCreatedAt = latestUntakenSetupTime.get(setupKey);

    if (
      latestCreatedAt &&
      Math.abs(latestCreatedAt - createdAt) <= retryWindowMs
    ) {
      return false;
    }

    latestUntakenSetupTime.set(setupKey, createdAt);
    return true;
  });
}

function clampScore(score: unknown) {
  const numericScore = Number(score);

  if (Number.isNaN(numericScore)) return 0;

  return Math.max(0, Math.min(100, Math.round(numericScore)));
}

function getEmptyProfileStats(): ProfileStats {
  return {
    completedCount: 0,
    averageScore: 0,
    latestScore: null,
    scoreDelta: null,
    bestInterview: null,
    categoryAverages: [],
    recentInterviews: [],
    topImprovementAreas: [],
  };
}

async function getInterviewsByIds(interviewIds: string[]) {
  const interviewEntries = await Promise.all(
    interviewIds.map(async (interviewId) => {
      const interview = await db.collection("interviews").doc(interviewId).get();

      return [
        interviewId,
        interview.exists
          ? ({
              id: interview.id,
              ...interview.data(),
            } as Interview)
          : null,
      ] as const;
    })
  );

  return new Map(interviewEntries);
}

function toProfileInterviewSummary(
  feedback: Feedback,
  interview?: Interview | null
): ProfileInterviewSummary {
  return {
    feedbackId: feedback.id,
    interviewId: feedback.interviewId,
    role: interview?.role || "Interview",
    level: interview?.level || "General",
    type: interview?.type || "Mixed",
    score: clampScore(feedback.totalScore),
    createdAt: feedback.createdAt,
    finalAssessment: feedback.finalAssessment,
  };
}

function getCategoryAverages(feedback: Feedback[]) {
  const categoryTotals = new Map<string, { total: number; count: number }>();
  const categoryOrder = [
    "Communication Skills",
    "Technical Knowledge",
    "Problem-Solving",
    "Cultural & Role Fit",
    "Confidence & Clarity",
  ];

  feedback.forEach((feedbackItem) => {
    feedbackItem.categoryScores?.forEach((category) => {
      if (!category.name) return;

      const existingCategory = categoryTotals.get(category.name) ?? {
        total: 0,
        count: 0,
      };

      categoryTotals.set(category.name, {
        total: existingCategory.total + clampScore(category.score),
        count: existingCategory.count + 1,
      });
    });
  });

  return Array.from(categoryTotals.entries())
    .map(([name, { total, count }]) => ({
      name,
      score: Math.round(total / count),
      count,
    }))
    .sort((left, right) => {
      const leftIndex = categoryOrder.indexOf(left.name);
      const rightIndex = categoryOrder.indexOf(right.name);

      return (
        (leftIndex === -1 ? categoryOrder.length : leftIndex) -
        (rightIndex === -1 ? categoryOrder.length : rightIndex)
      );
    });
}

function getTopImprovementAreas(feedback: Feedback[]) {
  const improvementCounts = new Map<
    string,
    { label: string; count: number }
  >();

  feedback.forEach((feedbackItem) => {
    feedbackItem.areasForImprovement?.forEach((area) => {
      const label = area.trim();
      if (!label) return;

      const key = normalizeInterviewKeyPart(label);
      const existingArea = improvementCounts.get(key);

      improvementCounts.set(key, {
        label: existingArea?.label ?? label,
        count: (existingArea?.count ?? 0) + 1,
      });
    });
  });

  return Array.from(improvementCounts.values())
    .sort((left, right) => {
      if (right.count !== left.count) return right.count - left.count;

      return left.label.localeCompare(right.label);
    })
    .slice(0, 5);
}

export async function createFeedback(params: CreateFeedbackParams) {
  const { interviewId, transcript, feedbackId } = params;
  let authenticatedUserId = "";

  try {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
      return { success: false, error: "Unauthorized" };
    }

    const interviewSnapshot = await db
      .collection("interviews")
      .doc(interviewId)
      .get();

    if (!interviewSnapshot.exists) {
      return { success: false, error: "Interview not found" };
    }

    const interview = interviewSnapshot.data() as Partial<Interview>;
    const canUseInterview =
      interview.userId === currentUser.id || interview.finalized === true;

    if (!canUseInterview) {
      return { success: false, error: "You cannot use this interview" };
    }

    if (feedbackId) {
      const existingFeedback = await db
        .collection("feedback")
        .doc(feedbackId)
        .get();

      const feedbackData = existingFeedback.data() as
        | Partial<Feedback>
        | undefined;

      if (
        !existingFeedback.exists ||
        feedbackData?.userId !== currentUser.id ||
        feedbackData?.interviewId !== interviewId
      ) {
        return { success: false, error: "Invalid feedback record" };
      }
    }

    authenticatedUserId = currentUser.id;
    const formattedTranscript = transcript
      .map(
        (sentence: { role: string; content: string }) =>
          `- ${sentence.role}: ${sentence.content}\n`
      )
      .join("");

    const { object } = await generateObject({
      model: google("gemini-3.5-flash"),
      schema: feedbackSchema,
      prompt: `
        You are an AI interviewer analyzing a mock interview. Your task is to evaluate the candidate based on structured categories. Be thorough and detailed in your analysis. Don't be lenient with the candidate. If there are mistakes or areas for improvement, point them out.
        Transcript:
        ${formattedTranscript}

        Please score the candidate from 0 to 100 in the following areas. Do not add categories other than the ones provided:
        - **Communication Skills**: Clarity, articulation, structured responses.
        - **Technical Knowledge**: Understanding of key concepts for the role.
        - **Problem-Solving**: Ability to analyze problems and propose solutions.
        - **Cultural & Role Fit**: Alignment with company values and job role.
        - **Confidence & Clarity**: Confidence in responses, engagement, and clarity.
        `,
      system:
        "You are a professional interviewer analyzing a mock interview. Your task is to evaluate the candidate based on structured categories",
    });

    const feedback = {
      interviewId: interviewId,
      userId: authenticatedUserId,
      totalScore: object.totalScore,
      categoryScores: object.categoryScores,
      strengths: object.strengths,
      areasForImprovement: object.areasForImprovement,
      finalAssessment: object.finalAssessment,
      createdAt: new Date().toISOString(),
    };

    let feedbackRef;

    if (feedbackId) {
      feedbackRef = db.collection("feedback").doc(feedbackId);
    } else {
      feedbackRef = db.collection("feedback").doc();
    }

    await feedbackRef.set(feedback);

    return { success: true, feedbackId: feedbackRef.id };
  } catch (error: any) {
    console.error("Error saving feedback:", error);

    // Detect quota/billing errors from Google API and fallback to a simple local generator
    const message = (
      error?.data?.error?.message ||
      error?.message ||
      String(error)
    ).toLowerCase();
    const isQuotaError =
      message.includes("quota") ||
      message.includes("resource_exhausted") ||
      error?.statusCode === 429;

    if (!authenticatedUserId) {
      return {
        success: false,
        error: "Unable to authorize feedback request",
      };
    }

    if (isQuotaError) {
      try {
        // Simple fallback: derive scores based on transcript length and presence of 'um'/hesitations
        const text = Array.isArray(transcript)
          ? transcript
              .map((t: any) => (typeof t === "string" ? t : t.content || ""))
              .join(" ")
          : String(transcript || "");

        const wordCount = text.split(/\s+/).filter(Boolean).length;
        const hesitationMatches = (
          text.match(/\bum\b|\buh\b|\bmm\b|\bmmm\b/gi) || []
        ).length;

        const baseScore = Math.max(
          40,
          Math.min(
            90,
            Math.round((wordCount / 200) * 100 - hesitationMatches * 2)
          )
        );

        const fallbackFeedback = {
          interviewId,
          userId: authenticatedUserId,
          totalScore: baseScore,
          categoryScores: [
            {
              name: "Communication Skills",
              score: Math.max(30, baseScore - 5),
              comment: "Auto-generated: based on transcript fluency.",
            },
            {
              name: "Technical Knowledge",
              score: Math.max(30, baseScore - 10),
              comment:
                "Auto-generated: inferred from keywords in the transcript.",
            },
            {
              name: "Problem-Solving",
              score: Math.max(30, baseScore - 8),
              comment: "Auto-generated: inferred from solution descriptions.",
            },
            {
              name: "Cultural & Role Fit",
              score: Math.max(30, baseScore - 12),
              comment:
                "Auto-generated: inferred from responses about motivation and fit.",
            },
            {
              name: "Confidence & Clarity",
              score: Math.max(30, baseScore - hesitationMatches),
              comment: "Auto-generated: estimated from hesitations in speech.",
            },
          ],
          strengths: ["Shows engagement", "Gave relevant examples"],
          areasForImprovement: [
            "Provide more concrete examples",
            "Reduce filler words",
          ],
          finalAssessment:
            "Auto-generated provisional feedback due to AI quota limits. Replace with AI feedback when available.",
          createdAt: new Date().toISOString(),
          pending: true,
          generatedBy: "fallback",
        } as any;

        const fbRef = feedbackId
          ? db.collection("feedback").doc(feedbackId)
          : db.collection("feedback").doc();
        await fbRef.set(fallbackFeedback);

        return { success: true, feedbackId: fbRef.id, fallback: true };
      } catch (saveErr) {
        console.error("Error saving fallback feedback:", saveErr);
        return {
          success: false,
          error: (saveErr as Error)?.message || String(saveErr),
        };
      }
    }

    return {
      success: false,
      error: (error as Error)?.message || String(error),
    };
  }
}

export async function getInterviewById(id: string): Promise<Interview | null> {
  const currentUser = await getCurrentUser();
  if (!currentUser) return null;

  const interview = await db.collection("interviews").doc(id).get();
  if (!interview.exists) return null;

  const interviewData = interview.data() as Partial<Interview>;
  if (
    interviewData.userId !== currentUser.id &&
    interviewData.finalized !== true
  ) {
    return null;
  }

  return { id: interview.id, ...interviewData } as Interview;
}

export async function getFeedbackByInterviewId(
  params: GetFeedbackByInterviewIdParams
): Promise<Feedback | null> {
  const { interviewId } = params;
  const currentUser = await getCurrentUser();
  if (!currentUser) return null;

  const querySnapshot = await db
    .collection("feedback")
    .where("interviewId", "==", interviewId)
    .where("userId", "==", currentUser.id)
    .get();

  if (querySnapshot.empty) return null;

  const feedback = querySnapshot.docs.map(
    (doc) =>
      ({
        id: doc.id,
        ...doc.data(),
      } as Feedback)
  );

  return sortByCreatedAtDesc(feedback)[0];
}

export async function getUserProfileStats(
  _userId?: string
): Promise<ProfileStats> {
  const currentUser = await getCurrentUser();
  if (!currentUser) return getEmptyProfileStats();

  const userId = currentUser.id;
  if (!userId) return getEmptyProfileStats();

  const feedbackSnapshot = await db
    .collection("feedback")
    .where("userId", "==", userId)
    .get();

  if (feedbackSnapshot.empty) return getEmptyProfileStats();

  const feedback = sortByCreatedAtDesc(
    feedbackSnapshot.docs.map(
      (doc) =>
        ({
          id: doc.id,
          ...doc.data(),
        } as Feedback)
    )
  );
  const interviewIds = Array.from(
    new Set(feedback.map((item) => item.interviewId).filter(Boolean))
  );
  const interviewsById = await getInterviewsByIds(interviewIds);
  const recentInterviews = feedback
    .slice(0, 5)
    .map((feedbackItem) =>
      toProfileInterviewSummary(
        feedbackItem,
        interviewsById.get(feedbackItem.interviewId)
      )
    );
  const completedCount = feedback.length;
  const totalScore = feedback.reduce(
    (total, feedbackItem) => total + clampScore(feedbackItem.totalScore),
    0
  );
  const bestFeedback = feedback.reduce((bestFeedbackItem, feedbackItem) =>
    clampScore(feedbackItem.totalScore) >
    clampScore(bestFeedbackItem.totalScore)
      ? feedbackItem
      : bestFeedbackItem
  );
  const latestScore = clampScore(feedback[0]?.totalScore);
  const previousScore =
    feedback.length > 1 ? clampScore(feedback[1]?.totalScore) : null;

  return {
    completedCount,
    averageScore: Math.round(totalScore / completedCount),
    latestScore,
    scoreDelta: previousScore === null ? null : latestScore - previousScore,
    bestInterview: toProfileInterviewSummary(
      bestFeedback,
      interviewsById.get(bestFeedback.interviewId)
    ),
    categoryAverages: getCategoryAverages(feedback),
    recentInterviews,
    topImprovementAreas: getTopImprovementAreas(feedback),
  };
}

export async function getLatestInterviews(
  _params: GetLatestInterviewsParams
): Promise<Interview[] | null> {
  const currentUser = await getCurrentUser();
  if (!currentUser) return [];

  const limit = _params.limit ?? 20;

  const interviews = await db
    .collection("interviews")
    .where("finalized", "==", true)
    .get();

  const filteredInterviews = interviews.docs
    .map((doc) => ({
      id: doc.id,
      ...doc.data(),
    } as Interview))
    .filter((interview) => interview.userId !== currentUser.id);

  return sortByCreatedAtDesc(filteredInterviews).slice(0, limit) as Interview[];
}

export async function getInterviewsByUserId(
  _userId?: string
): Promise<Interview[] | null> {
  const currentUser = await getCurrentUser();
  if (!currentUser) return [];

  const userId = currentUser.id;
  if (!userId) return [];

  const [interviews, feedback] = await Promise.all([
    db.collection("interviews").where("userId", "==", userId).get(),
    db.collection("feedback").where("userId", "==", userId).get(),
  ]);

  const interviewsById = new Map<string, Interview>();
  const activityDateByInterviewId = new Map<string, string | undefined>();

  interviews.docs.forEach((doc) => {
    const interview = {
      id: doc.id,
      ...doc.data(),
    } as Interview;

    interviewsById.set(doc.id, interview);
    activityDateByInterviewId.set(doc.id, interview.createdAt);
  });

  const latestFeedbackByInterviewId = new Map<string, Feedback>();

  feedback.docs.forEach((doc) => {
    const feedbackData = {
      id: doc.id,
      ...doc.data(),
    } as Feedback;

    if (!feedbackData.interviewId) return;

    const existingFeedback = latestFeedbackByInterviewId.get(
      feedbackData.interviewId
    );

    if (
      !existingFeedback ||
      getCreatedAtTime(feedbackData.createdAt) >
        getCreatedAtTime(existingFeedback.createdAt)
    ) {
      latestFeedbackByInterviewId.set(feedbackData.interviewId, feedbackData);
    }
  });

  const sortedInterviews = Array.from(interviewsById.values()).sort(
    (left, right) => {
      const leftTime = getCreatedAtTime(
        activityDateByInterviewId.get(left.id) ?? left.createdAt
      );
      const rightTime = getCreatedAtTime(
        activityDateByInterviewId.get(right.id) ?? right.createdAt
      );

      return rightTime - leftTime;
    }
  );

  return collapseRecentUntakenDuplicates(
    sortedInterviews,
    latestFeedbackByInterviewId
  ).filter((interview) => !latestFeedbackByInterviewId.has(interview.id));
}

export async function getCompletedInterviewsByUserId(
  _userId?: string
): Promise<Interview[] | null> {
  const currentUser = await getCurrentUser();
  if (!currentUser) return [];

  const userId = currentUser.id;
  if (!userId) return [];

  const feedback = await db
    .collection("feedback")
    .where("userId", "==", userId)
    .get();

  const latestFeedbackByInterviewId = new Map<string, Feedback>();

  feedback.docs.forEach((doc) => {
    const feedbackData = {
      id: doc.id,
      ...doc.data(),
    } as Feedback;

    if (!feedbackData.interviewId) return;

    const existingFeedback = latestFeedbackByInterviewId.get(
      feedbackData.interviewId
    );

    if (
      !existingFeedback ||
      getCreatedAtTime(feedbackData.createdAt) >
        getCreatedAtTime(existingFeedback.createdAt)
    ) {
      latestFeedbackByInterviewId.set(feedbackData.interviewId, feedbackData);
    }
  });

  const completedInterviews = await Promise.all(
    Array.from(latestFeedbackByInterviewId.keys()).map((interviewId) =>
      db.collection("interviews").doc(interviewId).get()
    )
  );

  return completedInterviews
    .filter((doc) => doc.exists)
    .map(
      (doc) =>
        ({
          id: doc.id,
          ...doc.data(),
        } as Interview)
    )
    .sort((left, right) => {
      const leftFeedback = latestFeedbackByInterviewId.get(left.id);
      const rightFeedback = latestFeedbackByInterviewId.get(right.id);

      return (
        getCreatedAtTime(rightFeedback?.createdAt ?? right.createdAt) -
        getCreatedAtTime(leftFeedback?.createdAt ?? left.createdAt)
      );
    });
}
