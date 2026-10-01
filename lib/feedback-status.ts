export function isScoredFeedback(feedback: { status?: string; pending?: boolean; generatedBy?: string; totalScore?: number }) {
  return feedback.status !== "pending" && feedback.pending !== true && feedback.generatedBy !== "fallback" && typeof feedback.totalScore === "number" && Number.isFinite(feedback.totalScore);
}
