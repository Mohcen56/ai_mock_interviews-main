import dayjs from "dayjs";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import CategoryScoreBars from "@/components/CategoryScoreBars";
import ProfileScoreCard from "@/components/ProfileScoreCard";

interface ProfileDashboardProps {
  user: User;
  stats: ProfileStats;
}

function formatScore(score: number | null) {
  return score === null ? "---" : `${score}/100`;
}

function formatTrend(scoreDelta: number | null) {
  if (scoreDelta === null) return "Complete another interview to compare";
  if (scoreDelta > 0) return `+${scoreDelta} since last interview`;
  if (scoreDelta < 0) return `${scoreDelta} since last interview`;

  return "No change since last interview";
}

function getTrendTone(scoreDelta: number | null) {
  if (scoreDelta === null || scoreDelta === 0) return "neutral";
  if (scoreDelta > 0) return "positive";

  return "warning";
}

const ProfileDashboard = ({ user, stats }: ProfileDashboardProps) => {
  const hasCompletedInterviews = stats.completedCount > 0;
  const bestInterview = stats.bestInterview;

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary-200">
          {user.name}
        </p>
        <h1 className="text-4xl font-semibold text-primary-100">Profile</h1>
      </div>

      {!hasCompletedInterviews ? (
        <div className="card-border w-full">
          <div className="dark-gradient rounded-2xl p-8 flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <h2>No completed interviews yet</h2>
              <p>Finish an interview to start building your score history.</p>
            </div>

            <Button asChild className="btn-primary w-fit">
              <Link href="/interview">Start Interview</Link>
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <ProfileScoreCard
              title="Average Score"
              value={formatScore(stats.averageScore)}
              detail={`${stats.completedCount} completed ${
                stats.completedCount === 1 ? "interview" : "interviews"
              }`}
              tone="positive"
            />
            <ProfileScoreCard
              title="Latest Score"
              value={formatScore(stats.latestScore)}
              detail={formatTrend(stats.scoreDelta)}
              tone={getTrendTone(stats.scoreDelta)}
            />
            <ProfileScoreCard
              title="Best Score"
              value={formatScore(bestInterview?.score ?? null)}
              detail={bestInterview?.role ?? "No interview yet"}
              tone="positive"
            />
            <ProfileScoreCard
              title="Focus Areas"
              value={String(stats.topImprovementAreas.length)}
              detail="Repeated improvement themes"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.25fr_0.75fr]">
            <div className="flex flex-col gap-6">
              <div className="card-border w-full">
                <div className="dark-gradient rounded-2xl p-6">
                  <div className="mb-6 flex items-center justify-between gap-4">
                    <h2>Category Averages</h2>
                    <p className="text-sm">{stats.completedCount} results</p>
                  </div>

                  <CategoryScoreBars categories={stats.categoryAverages} />
                </div>
              </div>

              <div className="card-border w-full">
                <div className="dark-gradient rounded-2xl p-6">
                  <div className="mb-4 flex items-center justify-between gap-4">
                    <h2>Recent Interviews</h2>
                    <Button asChild className="btn-secondary min-h-9 px-4">
                      <Link href="/">Dashboard</Link>
                    </Button>
                  </div>

                  <div className="flex flex-col">
                    {stats.recentInterviews.map((interview) => (
                      <div
                        key={interview.feedbackId}
                        className="flex flex-col gap-3 border-t border-light-800 py-4 first:border-t-0 first:pt-0 md:flex-row md:items-center md:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-white capitalize">
                            {interview.role} Interview
                          </p>
                          <p className="mt-1 text-sm">
                            {interview.level} - {interview.type} -{" "}
                            {dayjs(interview.createdAt).format("MMM D, YYYY")}
                          </p>
                          {interview.finalAssessment && (
                            <p className="mt-2 line-clamp-2 text-sm">
                              {interview.finalAssessment}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <p className="font-semibold text-primary-200">
                            {interview.score}/100
                          </p>
                          <Button
                            asChild
                            className="btn-primary min-h-9 px-4"
                          >
                            <Link
                              href={`/interview/${interview.interviewId}/feedback`}
                            >
                              Feedback
                            </Link>
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <aside className="flex flex-col gap-6">
              <div className="card-border w-full">
                <div className="dark-gradient rounded-2xl p-6">
                  <h2>Top Improvements</h2>

                  <div className="mt-5 flex flex-col gap-3">
                    {stats.topImprovementAreas.length > 0 ? (
                      stats.topImprovementAreas.map((area) => (
                        <div
                          key={area.label}
                          className="flex items-start justify-between gap-4 rounded-lg bg-dark-200 px-4 py-3"
                        >
                          <p className="text-sm">{area.label}</p>
                          <span className="rounded-full bg-light-800 px-2 py-1 text-xs font-semibold text-primary-100">
                            {area.count}
                          </span>
                        </div>
                      ))
                    ) : (
                      <p>No improvement areas logged yet</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="card-border w-full">
                <div className="dark-gradient rounded-2xl p-6">
                  <h2>Best Interview</h2>

                  {bestInterview ? (
                    <div className="mt-5 flex flex-col gap-4">
                      <div>
                        <p className="text-5xl font-semibold text-success-100">
                          {bestInterview.score}/100
                        </p>
                        <p className="mt-2 capitalize">
                          {bestInterview.role} Interview
                        </p>
                        <p className="mt-1 text-sm">
                          {bestInterview.level} - {bestInterview.type}
                        </p>
                      </div>

                      <Button asChild className="btn-primary w-fit">
                        <Link
                          href={`/interview/${bestInterview.interviewId}/feedback`}
                        >
                          View Feedback
                        </Link>
                      </Button>
                    </div>
                  ) : (
                    <p className="mt-5">No completed interviews yet</p>
                  )}
                </div>
              </div>
            </aside>
          </div>
        </>
      )}
    </section>
  );
};

export default ProfileDashboard;
