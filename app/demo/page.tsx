import Link from "next/link";

const questions = [
  "Tell me about a React project you built and the decisions you made.",
  "How would you investigate a page that renders slowly?",
  "Describe a challenge you solved while working with an API.",
  "Tell me about a time you worked through a team blocker.",
  "Why are you a good fit for this frontend role?",
];

export default function DemoPage() {
  return <main className="mx-auto max-w-5xl px-6 py-12 flex flex-col gap-10">
    <header className="flex flex-col gap-4">
      <p className="text-primary-200">AIprep ? Interactive preview</p>
      <h1>Practice an interview, then learn from your answers.</h1>
      <p>Explore a sample frontend interview without an account. This preview uses fictional responses and illustrative feedback. Voice calls and saved progress are available after signing in.</p>
      <Link href="/sign-up" className="btn-primary w-fit">Start your own interview</Link>
    </header>
    <section className="card-border"><div className="card p-8 flex flex-col gap-4">
      <h2>1. Choose your interview</h2>
      <p>Frontend Developer ? Mid level ? Mixed ? React, TypeScript</p>
      <p>The app saves five questions based on your role, level, interview type, and tools.</p>
      <ol className="list-decimal pl-6 space-y-3">{questions.map((question) => <li key={question}>{question}</li>)}</ol>
    </div></section>
    <section className="card-border"><div className="card p-8 flex flex-col gap-4">
      <h2>2. Answer the interviewer</h2>
      <p>In a real session, the voice interviewer asks the saved questions and collects a transcript.</p>
      <details className="rounded-lg border p-5"><summary className="cursor-pointer font-semibold">Show a sample conversation</summary>
        <p className="mt-4"><strong>Interviewer:</strong> How would you investigate a page that renders slowly?</p>
        <p className="mt-4"><strong>Candidate:</strong> I would reproduce the issue, use the React Profiler to identify expensive renders, and measure network requests. In my last project, narrowing a context provider reduced unnecessary updates. I would compare the measurements before and after each change.</p>
      </details>
    </div></section>
    <section className="card-border"><div className="card p-8 flex flex-col gap-4">
      <h2>3. Review feedback</h2>
      <p className="text-primary-200">Illustrative feedback ? Sample only</p>
      <p><strong>Strength:</strong> The response starts with measurement and explains a concrete intervention.</p>
      <p><strong>Improve:</strong> Include the measured impact and explain how you would rule out network or browser layout bottlenecks.</p>
      <p>Completed AI evaluations provide category scores and progress trends. If evaluation fails, the transcript stays pending and does not affect averages.</p>
      <Link href="/sign-in" className="btn-secondary w-fit">Sign in to practice</Link>
    </div></section>
  </main>;
}
