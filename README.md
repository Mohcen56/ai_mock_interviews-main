# AIprep

AIprep is an AI-powered mock interview web application. It helps a user create a personalized interview, complete the interview through a real-time voice assistant, and receive structured feedback after the session.

The project combines a Next.js full-stack application with Firebase authentication, Firestore storage, Vapi voice calls, and Google Gemini feedback generation. The goal is to make interview practice more interactive than a normal question list by simulating a spoken interview and then evaluating the user's answers.

## Main Features

- Email/password sign up and sign in with Firebase Authentication.
- Protected dashboard pages using Firebase Admin session cookies.
- Voice-based interview generation using Vapi.
- Interview records stored in Firestore with role, level, type, tech stack, and generated questions.
- Real-time AI interviewer that asks the saved questions in a voice call.
- Transcript collection from the interview conversation.
- AI feedback generation with scores, strengths, weaknesses, and a final assessment.
- Completed interview history with feedback pages.
- Duplicate prevention for recently generated interviews.
- Fallback feedback generation when the Gemini API quota is unavailable.

## Tech Stack

| Area | Technology |
| --- | --- |
| Frontend and backend | Next.js 16, React 19, TypeScript |
| Styling | Tailwind CSS, shadcn-style UI components |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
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

When the user starts a new interview, the app opens a Vapi workflow call. The user explains the target role, experience level, interview type, and technology stack.

Vapi sends the collected criteria to the app through the webhook route:

`POST /api/vapi/generate`

The route normalizes the criteria, builds a stable generation key, prevents duplicate interview creation, generates interview questions, and saves the interview in Firestore.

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

After the interview ends, the transcript is analyzed by Gemini. The app asks the model to return structured feedback that matches a Zod schema.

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

The result is saved in the `feedback` collection in Firestore. If the Gemini API quota is exceeded, the app saves provisional fallback feedback so the user still receives a result instead of losing the session.

Relevant files:

- `lib/actions/general.action.ts`
- `app/(root)/interview/[id]/feedback/page.tsx`
- `constants/index.ts`

## Firestore Collections

### `users`

Stores the profile created during sign up.

```ts
{
  name: string;
  email: string;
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

Stores the result of a completed interview.

```ts
{
  interviewId: string;
  userId: string;
  totalScore: number;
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
  (root)/                  Protected dashboard and interview routes
  api/vapi/generate/       Vapi webhook for interview generation
components/                Reusable UI and interview components
constants/                 Vapi assistant configuration and schemas
firebase/                  Firebase client and admin setup
lib/actions/               Server actions for auth, interviews, and feedback
types/                     Shared TypeScript types
public/                    Images and static assets
```

## Environment Variables

Create a `.env.local` file for local development. Do not commit this file.

```env
NEXT_PUBLIC_VAPI_WEB_TOKEN=
NEXT_PUBLIC_VAPI_WORKFLOW_ID=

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
- Added a fallback feedback path when Gemini quota or billing limits block AI feedback.
- Organized dashboard data into active, completed, and available interview sections.
- Improved interview cards with level labels, scores, feedback state, and tech icons.
- Kept authentication protected with server-side session validation.

## Academic Summary

AIprep demonstrates how a modern full-stack web application can connect authentication, database storage, voice AI, and generative AI into one complete workflow. The main technical challenge is coordinating several asynchronous systems: Firebase sessions, Vapi calls, webhook events, Firestore writes, transcript capture, and AI feedback generation.

The project shows practical use of server components, client components, server actions, API routes, schema validation, and external service integration. It also handles real application problems such as protected routes, duplicate webhook events, missing sessions, API quota errors, and deployment environment configuration.
