# InterviewAssistant — AI-Powered Voice Technical Interviewer

**Live Demo:** https://interview-assistant-1nzt.vercel.app/<br>
**Demo Video made by a User:**https://drive.google.com/file/d/1zK4uOnS1t2cO5LEwG78wOdjcmMNYR18y/view?usp=sharing
---

## What is InterviewAssistant?

InterviewAssistant is an AI-powered technical interview simulator that allows candidates to practise explaining technical concepts through a conversational interview.

Instead of solving coding problems in an online editor or interacting with a static list of questions, candidates participate in a spoken interview with an AI interviewer. The interviewer asks technical questions, evaluates responses, asks follow-up questions, and provides an interview performance report at the end.

The idea is to make technical interview preparation feel closer to an actual verbal interview, where a candidate must demonstrate not only technical knowledge but also the ability to explain concepts clearly and reason through problems.

The application uses browser-based speech recognition and speech synthesis for voice interaction, with Groq-powered AI responses and evaluation.

## How it works

1. **Start an interview:** The candidate starts a new interview session and can check microphone access.
2. **Listen to the interviewer:** The AI generates an opening technical question, which can be read and played aloud through the browser.
3. **Respond naturally:** The candidate can answer using their microphone or type a response.
4. **Receive follow-up questions:** The AI evaluates the response and determines how the interview should proceed.
5. **Review performance:** At the end, the candidate can view a report containing evaluation results and individual question feedback.

## Key Features

- **Voice-based interaction:** Uses the browser's Web Speech API for speech recognition and speech synthesis.
- **Text input fallback:** Candidates can type answers if microphone access or speech recognition is unavailable.
- **AI-driven technical interviews:** Uses Groq's language model to generate interview questions and conversational responses.
- **Answer evaluation:** Evaluates technical accuracy and classifies answers as `CORRECT`, `PARTIAL`, `INCORRECT`, or `DONT_KNOW`.
- **Adaptive interview flow:** Uses the evaluation outcome to decide whether to ask a follow-up, probe an incomplete answer, offer a recovery opportunity, or move to another topic.
- **Performance report:** Displays the average score, question count, evaluation categories, and individual feedback.
- **Configurable voice playback:** Candidates can enable or disable the interviewer's spoken responses.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React.js, Vite, CSS |
| Backend | Node.js, Express.js |
| AI | Groq API, Groq SDK |
| Speech Recognition | Browser Web Speech API |
| Speech Synthesis | Browser SpeechSynthesis API |
| Deployment | Vercel |
| Version Control | Git, GitHub |

## Architecture

The application is split into two independently deployed projects within the same GitHub repository.

```text
InterviewAssistant/
│
├── client/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── ...
│   ├── package.json
│   └── ...
│
├── server/
│   ├── server.js
│   ├── package.json
│   └── ...
│
└── README.md
```

### Request flow

```text
Candidate
    |
    v
React Frontend
    |
    | Speech-to-text / Text input
    v
Express Backend
    |
    v
Groq API
    |
    v
AI Interviewer
    |
    | Question / Follow-up / Evaluation
    v
Express Backend
    |
    v
React Frontend
    |
    v
Browser Text-to-Speech
```

The frontend and backend are deployed separately on Vercel. The frontend communicates with the backend through HTTP API requests, and the backend communicates with Groq to generate interview responses and evaluate candidate answers.

## Interview Logic

One of the main design decisions was to make the interviewer follow a structured evaluation and recovery process instead of simply generating unrelated questions.

The application evaluates each answer and uses the result to determine the next action.

| Evaluation | Interviewer behaviour |
|---|---|
| `CORRECT` | Ask a relevant follow-up question |
| `PARTIAL` | Probe the candidate's incomplete understanding |
| `INCORRECT` | Offer a recovery opportunity |
| `DONT_KNOW` | Offer a recovery opportunity |

A recovery opportunity is limited. If the candidate still cannot demonstrate sufficient understanding, the interviewer moves to a new topic rather than repeatedly asking about the same concept.

The evaluation is kept internal to the backend during the conversation. The candidate receives the interviewer's conversational response, while the evaluation data is recorded for the final report.

## Running Locally

### Prerequisites

- Node.js and npm
- A Groq API key
- A browser supporting the required speech APIs for voice interaction

### 1. Clone the repository

```bash
git clone https://github.com/Shubh3819/InterviewAssistant.git
cd InterviewAssistant
```

### 2. Install backend dependencies

```bash
npm install --prefix server
```

### 3. Install frontend dependencies

```bash
npm install --prefix client
```

### 4. Configure backend environment variables

Create a `.env` file inside the `server` directory:

```env
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=your_supported_groq_model
PORT=5000
```

Use a model identifier supported by your Groq account. Never commit your actual API key.

### 5. Start the backend

```bash
npm run dev --prefix server
```

### 6. Start the frontend

Open another terminal:

```bash
npm run dev --prefix client
```

The Vite development server will display the local frontend URL, usually:

```text
http://localhost:5173
```

For local development, configure the frontend API URL to point to your local Express server, or use the existing Vite proxy configuration.

## Deployment

The project uses two Vercel deployments:

| Deployment | Purpose |
|---|---|
| `interviewassistant-frontend` | React/Vite frontend |
| `interviewassistant-backend` | Express API backend |

The backend requires the following environment variables:

- `GROQ_API_KEY`
- `GROQ_MODEL`

The frontend must point its API requests to the deployed backend URL. The backend CORS configuration must allow the frontend's deployed origin.

The API key must remain on the backend and must never be exposed through a frontend environment variable.

## What Broke During Development and What I Learned

Deployment was not completely straightforward. A few issues surfaced while moving the application from local development to Vercel.

**1. Missing AI model configuration**

The backend initially returned an API error because the model parameter was missing from the Groq request. I corrected the deployment environment configuration by adding `GROQ_MODEL` alongside the API key.

**2. Incorrect frontend API routing**

The deployed frontend initially sent requests to its own `/api` route, resulting in a Vercel 404 response. I updated the frontend to call the separately deployed backend URL.

**3. Cross-origin requests**

Once the frontend and backend were deployed on separate domains, browser requests were blocked because the deployed frontend origin was not included in the backend's CORS configuration. I updated the allowed origins to include the local development URLs and deployed frontend domain.

**4. Serverless session persistence**

The backend currently stores interview sessions in an in-memory JavaScript `Map`. This works during local development, but it is not reliable across independent serverless function instances. A request may reach a different instance that does not contain the original session.

This is a known architectural limitation that needs to be addressed before relying on the application for concurrent or long-running production interviews.

I deliberately kept the initial implementation lightweight rather than introducing a database during the assessment.

## Limitations and Trade-offs

- Speech recognition depends on browser support and microphone permissions.
- Speech synthesis uses the browser's available voices.
- Typed responses are available as a fallback when voice recognition is unavailable.
- Interview sessions are currently stored in memory and are not persistent across independent serverless instances.
- There is no authentication, long-term interview history, or database-backed persistence.
- The application is a practice tool, not a validated hiring or candidate-screening system.
- AI evaluations can be imperfect and should be treated as practice feedback rather than an objective measure of technical ability.

## What I Would Build Next

Given another week, I would focus on the following improvements:

1. **Persistent session management:** Replace in-memory session storage with a reliable persistence layer so interviews remain consistent across serverless requests.
2. **More natural voice interaction:** Improve speech recognition handling, interruption management, and response timing.
3. **Custom interview configuration:** Allow candidates to select a programming language, technical subject, difficulty level, and interview duration.
4. **Better evaluation reports:** Add topic-wise performance analysis, improvement suggestions, and a more detailed breakdown of technical strengths and gaps.
5. **Real-user testing:** Gather feedback from more candidates and improve the interviewer based on where conversations become confusing or unnatural.

## Assessment Discussion

### Who is it for, and why did I choose this use case?

InterviewAssistant is designed for students, fresh graduates, and developers preparing for technical interviews.

I chose this problem because technical preparation is not just about knowing the correct answer. Candidates also need to communicate their understanding clearly, explain their reasoning, and respond to follow-up questions.

I wanted to build something that helps candidates practise this often-overlooked part of interview preparation.

### Who else could benefit from it?

- College students preparing for placement interviews.
- Fresh graduates preparing for their first software engineering role.
- Developers revising technical concepts before interviews.
- Coding bootcamp students practising technical communication.

### Where does the conversation most often go wrong?

Potential failure points include speech recognition errors, incomplete or ambiguous candidate answers, and AI evaluations that misunderstand an answer's intent.

Another important failure point is maintaining interview context between API requests. The current in-memory session implementation makes this particularly important in a serverless deployment.

### What would change if it had to support 1,000 users?

I would move session state to persistent shared storage, introduce proper session expiration and isolation, add rate limiting, and monitor API usage and latency.

I would also introduce request validation, stronger error handling, concurrency testing, and safeguards around Groq API usage.

### What did I deliberately choose not to build?

I kept the initial scope focused on the interview conversation and evaluation.

I did not build user authentication, a database, a candidate dashboard, video recording, resume parsing, or a recruitment management system. These features would have increased the scope without directly improving the core interview experience within the available assessment time.

I also could have built a personalised interview prep bot by parsing the resume of the candidate.

I could in production also add an accuracy score and end interview earlier for bad candidates and save tokens used in AI
I could also add written assessment in it but decided to keep it simple for now.

## Tools and AI Systems Used

- **React and Vite:** Frontend development.
- **Node.js and Express:** Backend and API development.
- **Groq API:** AI-generated interview questions, interviewer responses, and answer evaluation.
- **Browser Web Speech API:** Speech recognition.
- **Browser SpeechSynthesis API:** Spoken interviewer responses.
- **ChatGPT:** Development assistance, debugging, implementation guidance, and documentation.
- **Git and GitHub:** Version control and source-code hosting.
- **Vercel:** Frontend and backend deployment.
