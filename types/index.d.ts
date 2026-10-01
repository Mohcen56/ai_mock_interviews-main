interface Feedback {
  status?: "pending" | "completed";
  pending?: boolean;
  generatedBy?: string;
  transcript?: { role: string; content: string }[];
  id: string;
  interviewId: string;
  userId: string;
  totalScore: number;
  categoryScores: Array<{
    name: string;
    score: number;
    comment: string;
  }>;
  strengths: string[];
  areasForImprovement: string[];
  finalAssessment: string;
  createdAt: string;
}

interface ProfileCategoryAverage {
  name: string;
  score: number;
  count: number;
}

interface ProfileInterviewSummary {
  feedbackId: string;
  interviewId: string;
  role: string;
  level: string;
  type: string;
  score: number;
  createdAt: string;
  finalAssessment?: string;
}

interface ProfileImprovementArea {
  label: string;
  count: number;
}

interface ProfileStats {
  completedCount: number;
  averageScore: number;
  latestScore: number | null;
  scoreDelta: number | null;
  bestInterview: ProfileInterviewSummary | null;
  categoryAverages: ProfileCategoryAverage[];
  recentInterviews: ProfileInterviewSummary[];
  topImprovementAreas: ProfileImprovementArea[];
}

interface Interview {
  id: string;
  role: string;
  level: string;
  questions: string[];
  techstack: string[];
  createdAt: string;
  userId: string;
  type: string;
  finalized: boolean;
}

interface CreateFeedbackParams {
  interviewId: string;
  userId: string;
  transcript: { role: string; content: string }[];
  feedbackId?: string;
}

interface User {
  name: string;
  email: string;
  id: string;
  profileImage?: string;
}

interface InterviewCardProps {
  interviewId?: string;
  userId?: string;
  role: string;
  level?: string;
  type: string;
  techstack: string[];
  createdAt?: string;
}

interface AgentProps {
  userName: string;
  userId?: string;
  interviewId?: string;
  feedbackId?: string;
  type: "generate" | "interview";
  questions?: string[];
}

interface RouteParams {
  params: Promise<Record<string, string>>;
  searchParams: Promise<Record<string, string>>;
}

interface GetFeedbackByInterviewIdParams {
  interviewId: string;
  userId: string;
}

interface GetLatestInterviewsParams {
  userId: string;
  limit?: number;
}

interface SignInParams {
  email: string;
  idToken: string;
}

interface SignUpParams {
  idToken: string;
  name: string;
}

interface UpdateProfileParams {
  userId: string;
  name: string;
  profileImage?: string;
}

type FormType = "sign-in" | "sign-up";

interface InterviewFormProps {
  interviewId: string;
  role: string;
  level: string;
  type: string;
  techstack: string[];
  amount: number;
}

interface TechIconProps {
  techStack: string[];
}
