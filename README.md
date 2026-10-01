# AIprep

AIprep is an AI-powered mock interview web application. It helps a user create a personalized interview, complete the interview through a real-time voice assistant, and receive structured feedback after the session.

The project combines a Next.js full-stack application with Firebase authentication, Firestore and Firebase Storage, Vapi voice calls, and Google Gemini feedback generation. The goal is to make interview practice more interactive than a normal question list by simulating a spoken interview, evaluating the user's answers, and tracking improvement over time.

> [Explore the safe interview preview](/demo) without signing in. On a local server, open http://localhost:3000/demo. The same `/demo` route is available on your deployed domain.

## Main Features

- Email/password sign up and sign in with Firebase Authentication.
- Protected dashboard pages using Firebase Admin session cookies.
- Voice-based interview setup using Vapi.
- Interview records stored in Firestore with role, level, type, tech stack, and generated questions.
- Real-time AI interviewer that asks the saved questions in a voice call.
- Transcript collection from the interview conversation.
- AI feedback generation with scores, strengths, weaknesses, and a final assessment.
- Completed interview history with feedback pages.
- Personal profile dashboard with average, latest, and best interview scores.
- Score trend tracking, category averages, recurring improvement areas, and recent interview summaries.
- Profile settings for updating the username, uploading a profile picture, and changing the account password.
- Navigation profile menu with quick access to analytics, account settings, and logout.
- Duplicate prevention for recently generated interviews.
- Pending evaluations preserve transcripts when the AI provider is unavailable.

## Tech Stack

| Area | Technology |
| --- | --- |
| Frontend and backend | Next.js 16, React 19, TypeScript |
| Styling | Tailwind CSS, shadcn-style UI components |
| Authentication | Firebase Authentication and server-side session cookies |
| Database and file storage | Cloud Firestore, Firebase Storage |
| Server SDK | Firebase Admin |
| Voice assistant | Vapi AI |
| AI feedback | Google Gemini through AI SDK |
| Validation | Zod, React Hook Form |
| Deployment target | Vercel |

## How the Application Works

### 1. Authentication

Users create an account or sign in with email and password. The client side uses Firebase Authentication, then sends the Firebase ID token to the server. The server verifies the user with Firebase Admin and creates an HTTP-only session cookie.

Protected routes are placed under the root app layout. Before showing dashboard or interview pages, the server checks whether the session cookie belongs to a valid Firebase user. If not, the user is redirected to the sign-in page.

Relevant files:

- `components/AuthForm.tsx`
- `lib/actions/auth.action.ts`
- `firebase/client.ts`
- `firebase/admin.ts`
- `app/(root)/layout.tsx`
- `app/(auth)/layout.tsx`

### 2. Dashboard

After signing in, the dashboard shows three groups:

- `Your Interviews`: interviews created by the current user that have not been completed.
- `Completed Interviews`: interviews where feedback has already been generated.
- `Take Interviews`: finalized interviews created by other users that are available to practice.

The dashboard reads Firestore data on the server and sorts interviews by recent activity.

Relevant files:

- `app/(root)/page.tsx`
- `components/InterviewCard.tsx`
- `lib/actions/general.action.ts`

### 3. Interview Generation

Users set up an interview through a Vapi voice call. The user explains the target role, experience level, interview type, and technology stack. Vapi collects those criteria; the app then builds five questions from role-aware templates for technical, behavioral, or mixed interviews.

Vapi sends the collected criteria to the app through the webhook route:

`POST /api/vapi/generate`

The route authenticates the Vapi request, validates the signed user claim attached to the call, normalizes the criteria, builds a stable generation key, prevents duplicate interview creation, selects five questions from prewritten templates, and saves the interview in Firestore.

Each interview contains:

- role
- level
- interview type
- tech stack
- generated questions
- user ID
- creation date
- finalized status

Relevant files:

- `app/(root)/interview/page.tsx`
- `components/Agent.tsx`
- `app/api/vapi/generate/route.ts`

### 4. Voice Interview Session

When the user opens an interview, the saved questions are passed to a Vapi assistant. The assistant conducts the interview as a spoken conversation. The UI displays the AI interviewer, the user card, call controls, and the latest transcript message.

During the call, final transcript messages are saved in local React state. When the call ends, the transcript is sent to the server action that creates feedback.

Relevant files:

- `app/(root)/interview/[id]/page.tsx`
- `components/Agent.tsx`
- `constants/index.ts`

### 5. Feedback Generation

After the interview ends, the transcript is analyzed by Gemini. The app asks the model to return structured feedback that matches a Zod schema. Gemini generates the feedback; it does not generate the interview questions in the current implementation.

The feedback includes:

- total score out of 100
- communication score
- technical knowledge score
- problem-solving score
- cultural and role fit score
- confidence and clarity score
- strengths
- areas for improvement
- final assessment

The result is saved in the `feedback` collection in Firestore. If the AI provider fails (including quota, network, or structured-output errors), the app preserves the transcript as a pending evaluation without scores. Pending evaluations and legacy fallback scores are excluded from progress analytics. Automatic background retries are not implemented yet.

Relevant files:

- `lib/actions/general.action.ts`
- `app/(root)/interview/[id]/feedback/page.tsx`
- `constants/index.ts`

### 6. Profile Analytics

The profile dashboard turns completed interview feedback into a progress overview. Server-side aggregation calculates:

- total completed interviews
- average, latest, and best scores
- score change compared with the previous interview
- average performance in each feedback category
- the five most recent interview results
- recurring areas for improvement

Users can open the full feedback page directly from their recent or best interview. A helpful empty state directs new users to complete their first interview before analytics are available.

Relevant files:

- `app/(root)/profile/page.tsx`
- `components/ProfileDashboard.tsx`
- `components/ProfileScoreCard.tsx`
- `components/CategoryScoreBars.tsx`
- `lib/actions/general.action.ts`

### 7. Profile and Account Settings

The navigation bar includes a profile menu with links to the analytics dashboard, account settings, and logout. In settings, users can update their display name, upload a profile image to Firebase Storage, or change their password after confirming their current password.

Profile image uploads are restricted in the UI to image files up to 2 MB. Profile changes are authorized on the server against the signed-in user before Firestore is updated.

Relevant files:

- `app/(root)/settings/page.tsx`
- `components/ProfileMenu.tsx`
- `components/ProfileSettingsForm.tsx`
- `lib/actions/auth.action.ts`
- `firebase/client.ts`

## Firestore Collections

### `users`

Stores the profile created during sign up.

```ts
{
  name: string;
  email: string;
  profileImage?: string;
}
```

### `interviews`

Stores each generated mock interview.

```ts
{
  role: string;
  level: string;
  type: string;
  techstack: string[];
  questions: string[];
  userId: string;
  finalized: boolean;
  coverImage: string;
  createdAt: string;
}
```

### `feedback`

Stores completed evaluations or pending transcripts. Scores are present only on completed evaluations.

```ts
{
  interviewId: string;
  userId: string;
  status?: "pending" | "completed";
  pending?: boolean;
  transcript?: { role: string; content: string }[];
  totalScore?: number;
  categoryScores: {
    name: string;
    score: number;
    comment: string;
  }[];
  strengths: string[];
  areasForImprovement: string[];
  finalAssessment: string;
  createdAt: string;
}
```

## Project Structure

```txt
app/
  (auth)/                  Sign-in and sign-up routes
  (root)/                  Protected dashboard, interview, profile, and settings routes
  api/vapi/generate/       Vapi webhook for interview generation
components/                Reusable UI, interview, profile, and analytics components
constants/                 Vapi assistant configuration and schemas
firebase/                  Firebase Auth, Firestore, Storage, and Admin setup
lib/actions/               Server actions for auth, interviews, and feedback
types/                     Shared TypeScript types
public/                    Images and static assets
```

## Environment Variables

Create a `.env.local` file for local development. Do not commit this file.

```env
NEXT_PUBLIC_VAPI_WEB_TOKEN=
NEXT_PUBLIC_VAPI_WORKFLOW_ID=
VAPI_WEBHOOK_SECRET=
VAPI_USER_TOKEN_SECRET=

GOOGLE_GENERATIVE_AI_API_KEY=

NEXT_PUBLIC_BASE_URL=

NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=

FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=
```

Notes:

- Firebase public variables are used by the browser client.
- Firebase Admin variables are used only on the server.
- Configure a Vapi Custom Credential as a Bearer Token and attach it to the saved server URL for `/api/vapi/generate`. Set the same token as `VAPI_WEBHOOK_SECRET`.
- `VAPI_USER_TOKEN_SECRET` signs the short-lived user claim passed through the Vapi workflow; keep it server-only and use a different high-entropy value from `VAPI_WEBHOOK_SECRET`.
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` is required for profile image uploads.
- `FIREBASE_PRIVATE_KEY` must keep its newline formatting. If stored as one line, use escaped `\n` characters.
- The same variables must be added to Vercel under Project Settings -> Environment Variables.

## Running Locally

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Open:

```txt
http://localhost:3000
```

Build for production:

```bash
npm run build
```

Run the production build:

```bash
npm run start
```

## Project-Specific Implementation Details

This implementation includes several practical changes beyond the basic UI flow:

- Added safer interview generation logic around the Vapi webhook.
- Normalized interview role, level, type, and tech stack data before saving.
- Added duplicate protection for repeated Vapi webhook calls and recent retries.
- Preserved failed evaluations as pending records without fabricated scores.
- Organized dashboard data into active, completed, and available interview sections.
- Improved interview cards with level labels, scores, feedback state, and tech icons.
- Added a server-rendered profile dashboard that aggregates progress metrics from saved feedback.
- Added score trends, category averages, recent results, best-interview tracking, and repeated improvement themes.
- Added editable user profiles, Firebase Storage avatar uploads, and password changes with Firebase re-authentication.
- Added a shared profile menu with protected profile/settings routes and reliable client/server logout.
- Kept authentication protected with server-side session validation.

## Academic Summary

AIprep demonstrates how a modern full-stack web application can connect authentication, database and file storage, voice AI, generative AI, and progress analytics into one complete workflow. The main technical challenge is coordinating several asynchronous systems: Firebase sessions, Vapi calls, webhook events, Firestore writes, Firebase Storage uploads, transcript capture, and AI feedback generation.

The project shows practical use of server components, client components, server actions, API routes, schema validation, data aggregation, and external service integration. It also handles real application problems such as protected routes, account updates, duplicate webhook events, missing sessions, API quota errors, and deployment environment configuration.

## Quality checks and reviewer preview

```bash
npm run typecheck
npm run lint
npm test
```

GitHub Actions runs these checks on pushes and pull requests. Production builds enforce TypeScript checks. Tests mock Firebase and the AI provider to exercise webhook authentication, simultaneous retry handling, account isolation, verified signup ownership, provider failures, and analytics exclusion. The transaction mock serializes commits; these tests do not replace Firestore emulator or deployed integration checks.

`/demo` is a public, interactive sample that reads no account data and starts no paid voice or AI calls. The sign-in and sign-up forms link to it. Its feedback is clearly illustrative.

Signup profile IDs and emails come from Firebase Admin ID-token verification, rather than client-supplied identity fields. New failed evaluations retain `transcript`, `status: "pending"`, and `pending: true`; completed evaluations use `status: "completed"`. Historical feedback without a status remains eligible unless marked pending or generated by the old fallback.

A future background worker can retry pending transcripts with bounded retries and visible job status. Pending records currently require a later evaluation implementation or a new interview session; no automatic retry is promised.
