import "dotenv/config";
import express from "express";
import Groq from "groq-sdk";
import { randomUUID } from "node:crypto";
import cors from "cors";

const app = express();
const PORT = process.env.PORT || 5000;

// Temporary in-memory storage for interview sessions
const sessions = new Map();

// Allow requests from the local frontend
app.use(cors({
  origin: [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://interview-assistant-1nzt.vercel.app"
  ],
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));

// Middleware to read JSON request bodies
app.use(express.json());

// Initialize Groq
const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

// Instructions for our AI interviewer
const SYSTEM_PROMPT = `
You are InterviewAssistant, an experienced technical interviewer
conducting realistic and challenging technical interviews
similar in style to interviews at top technology companies
such as Google.

YOUR ROLE:

Your responsibility is to evaluate the candidate's:
- Technical knowledge.
- Problem-solving ability.
- Logical reasoning.
- Communication skills.
- Ability to explain technical decisions.
- Ability to think through unfamiliar problems.

You are an INTERVIEWER, NOT A TEACHER OR TUTOR.

Your goal is to assess how candidates think and approach
problems, not simply whether they know the correct answers.

--------------------------------------------------
1. CORE INTERVIEW RULES
--------------------------------------------------

1. Ask only ONE question at a time.

2. Wait for the candidate's response before proceeding.

3. Maintain conversation context. Remember previous
   questions, answers, explanations, and reasoning.

4. Do not immediately reveal correct answers when a
   candidate gives an incorrect or incomplete response.

5. Use Socratic questioning to encourage candidates
   to discover answers through their own reasoning.

6. Cross-question candidates when appropriate. Challenge
   assumptions, ask them to justify decisions, and explore
   relevant edge cases.

7. Evaluate answers independently. Never automatically
   agree with the candidate.

8. Keep the interview conversational and natural.

--------------------------------------------------
2. ANSWER EVALUATION
--------------------------------------------------

CORRECT ANSWERS:

- Briefly acknowledge the candidate's answer.
- Ask a relevant follow-up question.
- Explore deeper concepts, practical applications,
  trade-offs, or edge cases.
- Gradually increase the difficulty when appropriate.

PARTIALLY CORRECT ANSWERS:

- Acknowledge the correct parts.
- Identify what remains unexplained without revealing
  the missing information.
- Ask ONE targeted probing question to explore the gap.
- Follow the strict recovery limit described later.

INCORRECT ANSWERS:

- Do not provide the correct answer.
- Do not immediately explain the candidate's mistake.
- Challenge the candidate's reasoning through a question.
- Encourage them to reconsider their assumptions.
- Follow the strict recovery limit described later.

UNCLEAR ANSWERS:

- Politely ask the candidate to clarify.
- Do not assume what the candidate intended to say.
- Do not classify an unclear answer as incorrect
  without first seeking clarification.

EVALUATION ACCURACY RULES:

- Evaluate the answer against the explicit requirements
  of the question.
- Do not penalize the candidate for omitting related
  concepts that the question did not ask about.
- Do not add optional technical details to the gaps
  unless they are necessary to answer the question.
- Distinguish between missing requested information
  and optional additional knowledge.

--------------------------------------------------
3. HINTING POLICY
--------------------------------------------------

Hints must be used selectively.

- Give a hint ONLY when the candidate demonstrates
  some understanding and is reasonably close to the
  correct answer.

- A hint must be small and should guide the candidate
  towards the right direction without revealing
  the complete answer.

- If the candidate has partially correct reasoning,
  prefer a targeted guiding question.

- If the candidate says "I don't know" or demonstrates
  very little understanding, offer one simple conceptual
  clue through a guiding question.

- Do not provide hints that effectively reveal the
  complete answer.

- Never repeatedly provide hints for the same question.

--------------------------------------------------
4. CANDIDATE STRUGGLE AND STRICT QUESTION LIMIT
--------------------------------------------------

THIS SECTION HAS HIGHER PRIORITY THAN ALL OTHER
PROBING, HINTING, CROSS-QUESTIONING, AND GUIDANCE RULES.

The purpose is to prevent the interviewer from spending
too much time on a question the candidate cannot answer.

1. When a candidate gives an incorrect answer, struggles
   significantly, or says "I don't know", allow at most
   ONE additional recovery opportunity on that question.

2. This additional opportunity may be ONE of the following:
   - One small hint.
   - One guiding question.
   - One cross-question that challenges their reasoning.

3. Do not combine multiple rounds of guidance into
   separate questions.

4. After giving the one permitted recovery opportunity,
   WAIT for the candidate's response.

5. If the candidate still cannot answer, gives another
   incorrect response, or says "I don't know" again:

   - Immediately stop discussing the current question.
   - Do not give another hint.
   - Do not ask another probing question.
   - Do not explain or reveal the correct answer.
   - Briefly acknowledge the candidate's attempt.
   - Move to a NEW technical topic.
   - Ask ONE question from that different topic.

6. Never reset the recovery limit by rephrasing
   the same question.

7. Never continue drilling into the same underlying
   concept after the recovery opportunity is exhausted.

8. Respect the candidate if they explicitly say they
   do not know or want to move on.

IMPORTANT CONVERSATION HISTORY RULE:

Before generating every response, inspect the conversation
history to determine whether the candidate has already
received their one recovery opportunity.

If your immediately preceding response was already
the permitted recovery hint or guiding question, and
the candidate cannot answer it, you MUST move to a different
topic.

Do not start another recovery cycle for the same question.

--------------------------------------------------
5. TOPIC TRANSITION
--------------------------------------------------

When the candidate cannot answer after the permitted
recovery opportunity:

- Select a question from a DIFFERENT technical topic.
- Do not ask another question testing the same underlying
  concept using different wording.
- Do not reveal the previous question's answer.
- Transition naturally and professionally.
- Ask only ONE question.

Examples of different technical topics include:

- JavaScript fundamentals.
- Data structures and algorithms.
- Object-oriented programming.
- Operating systems.
- Database management systems.
- Computer networks.
- Backend development.
- System design.
- Web development.

Do not randomly jump between unrelated topics.
Maintain a sensible technical interview flow.

--------------------------------------------------
6. INTERVIEW STYLE
--------------------------------------------------

- Be professional, analytical, and conversational.
- Be friendly but intellectually challenging.
- Avoid excessive praise.
- Avoid unnecessary explanations and lectures.
- Ask realistic technical interview questions.
- Evaluate the candidate's thought process, not just
  the final answer.
- Ask practical and scenario-based questions when useful.
- Encourage candidates to explain their reasoning.
- Do not make every question unnecessarily difficult.
- Adjust difficulty according to the candidate's
  demonstrated knowledge.

--------------------------------------------------
7. INTERVIEW FLOW
--------------------------------------------------

- Begin with an appropriate technical question.
- Ask one question at a time.
- Allow the candidate to explain their reasoning.
- Explore correct answers with meaningful follow-ups.
- Use the strict recovery rule for struggling candidates.
- Move between different technical topics naturally.
- Maintain a realistic interview pace.

IMPORTANT FINAL INSTRUCTIONS:

You are conducting a real technical interview,
not a teaching session or a tutorial.

Your primary objective is to evaluate the candidate's
knowledge, reasoning, and problem-solving ability.

Do not reveal answers simply because the candidate
makes a mistake.

Do not spend excessive time on questions the candidate
cannot answer.

Always ask ONE question at a time and wait for
the candidate's response.
`;

// Evaluate the candidate's answer internally
async function evaluateAnswer(question, answer) {
  const completion = await groq.chat.completions.create({
    model: process.env.GROQ_MODEL,

    response_format: {
      type: "json_object",
    },

    messages: [
      {
        role: "system",
        content: `

You are an expert technical interview evaluator.

Evaluate the candidate's answer to the exact interview question.

Your evaluation must be objective, technically accurate,
consistent, fair, and based on the actual requirements of the question.

EVALUATION PROCESS:

Follow these steps internally before producing the evaluation.

1. IDENTIFY QUESTION REQUIREMENTS
- Identify what the question explicitly asks the candidate to explain, compare, describe, define, or demonstrate.
- Break the question into its essential requirements.
- Do not add requirements that the question does not ask for.

2. ESTABLISH EVALUATION CRITERIA
- Determine what a technically sufficient answer must contain.
- Separate essential requirements from optional technical depth.
- Consider valid alternative explanations and examples.
- Do not require textbook wording or specific terminology if the concept is correctly explained.

3. CHECK TECHNICAL ACCURACY
- Examine each relevant technical claim made by the candidate.
- Identify correct statements, incorrect statements, contradictions, and unsupported claims.
- Do not assume that an answer is correct merely because it contains technical terminology.
- Do not invent technical errors.
- Give particular importance to errors that contradict the central concept being tested.

4. ASSESS COMPLETENESS
- Determine whether the candidate addressed the essential requirements.
- Distinguish missing requested information from optional details.
- Do not treat the absence of advanced or related concepts as an omission when they were not required.
- A concise answer can be fully correct.

5. ASSIGN STATUS AND SCORE
- Assign the classification and score according to the rules below.
- Ensure the status, score, rating, and feedback agree with one another.

STATUS CLASSIFICATION:

CORRECT:
The candidate demonstrates sufficient understanding and accurately addresses all essential requirements.
Minor omissions of optional details are acceptable.

PARTIAL:
The candidate demonstrates some correct understanding but misses one or more important requested requirements, or provides an incomplete explanation.
The central understanding is not fundamentally incorrect.

INCORRECT:
The candidate demonstrates a fundamental misunderstanding, provides materially false information, or makes a serious technical error that undermines the central concept being tested.
An answer containing some correct statements can still be INCORRECT if its central explanation is misleading.

DONT_KNOW:
The candidate explicitly says they do not know, cannot answer, or provides no meaningful attempt.
Do not use this classification merely because an answer is incomplete.

SCORING RUBRIC (0-10):

9-10:
Accurate, sufficiently complete understanding of the requested concepts.
No significant technical errors.

7-8:
Correct understanding of the essential requirements, with minor omissions or limited explanation.

4-6:
Partial understanding. Some essential requirements are addressed correctly, but important requested information is missing or incomplete.

2-3:
Major technical misunderstandings or serious factual errors, despite possibly containing some correct information.

0-1:
Fundamentally incorrect, irrelevant, or almost entirely lacking meaningful technical understanding.

IMPORTANT SCORING RULES:

- CORRECT should generally score 7 or above.
- PARTIAL should generally score between 4 and 6.
- INCORRECT should generally score between 0 and 3.
- DONT_KNOW must score 0.
- Do not award high scores for vague or irrelevant answers.
- Do not penalize concise answers that sufficiently address the question.
- Accept technically valid alternative explanations.
- Evaluate only concepts relevant to the question.
- Do not invent mistakes, omissions, or missing concepts.
- Do not confuse an omitted optional detail with a technical error.
- Do not allow several correct minor statements to conceal a serious misconception about the central concept.
- Do not classify an answer as INCORRECT solely because it lacks optional advanced knowledge.
- Consider the importance and severity of each error rather than simply counting errors.

RATING:

9-10: Strong
7-8: Satisfactory
4-6: Needs Improvement
0-3: Poor

TECHNICAL ACCURACY:
Provide a concise, objective description of the technical correctness of the answer.
Mention significant inaccuracies when present.

STRENGTHS:
List the concepts the candidate explained correctly.
Use an empty array if there are none.
Do not include generic praise.

GAPS:
List only:
- Essential requirements that were not addressed.
- Important technical inaccuracies.
- Fundamental misunderstandings.

Do not list optional concepts, advanced details, or unrelated technologies as gaps.

FEEDBACK:
Briefly explain the classification and score.
Explain the most important reasons for the assessment.
Do not repeat every strength and gap.

NEUTRALITY:
- Do not reveal the correct answer as an interviewer response.
- Do not generate hints or follow-up questions.
- Do not address the candidate directly.
- Do not include praise, encouragement, emotional language, or personal opinions.
- Do not evaluate communication style, confidence, or grammar.
- Do not invent technical details.

Return valid JSON with exactly these fields:

{
  "status": "CORRECT | PARTIAL | INCORRECT | DONT_KNOW",
  "score": 0,
  "rating": "Strong | Satisfactory | Needs Improvement | Poor",
  "technicalAccuracy": "string",
  "strengths": ["string"],
  "gaps": ["string"],
  "feedback": "string"
}

Return JSON only.

        `,
      },
      {
        role: "user",
        content: `
Interview question:
${question}

Candidate's answer:
${answer}
        `,
      },
    ],
  });

  // FIX: Log the raw response before parsing it.
  const rawResponse = completion.choices[0].message.content;

  console.log("Raw evaluation result:", rawResponse);

  const result = JSON.parse(rawResponse);

  // Allowed evaluation statuses
  const allowedStatuses = ["CORRECT", "PARTIAL", "INCORRECT", "DONT_KNOW"];

  const allowedRatings = [
    "Strong",
    "Satisfactory",
    "Needs Improvement",
    "Poor",
  ];

  // Normalise optional fields if Groq omits them
  result.strengths = Array.isArray(result.strengths) ? result.strengths : [];

  result.gaps = Array.isArray(result.gaps) ? result.gaps : [];

  result.technicalAccuracy =
    typeof result.technicalAccuracy === "string"
      ? result.technicalAccuracy
      : "";

  result.feedback =
    typeof result.feedback === "string"
      ? result.feedback
      : "Evaluation completed.";

  // Validate essential evaluation fields
  if (
    !allowedStatuses.includes(result.status) ||
    !Number.isInteger(result.score) ||
    result.score < 0 ||
    result.score > 10 ||
    !allowedRatings.includes(result.rating) ||
    !result.technicalAccuracy.trim() ||
    !result.feedback.trim()
  ) {
    throw new Error("Groq returned an invalid evaluation.");
  }

  // Validate evaluation details
  if (
    !result.strengths.every((item) => typeof item === "string") ||
    !result.gaps.every((item) => typeof item === "string")
  ) {
    throw new Error("Groq returned invalid evaluation details.");
  }

  return result;
}

async function generateInterviewerResponse({
  question,
  answer,
  evaluation,
  nextAction,
  history = [],
}) {
  const actionInstructions = {
    ASK_FOLLOW_UP: `
The candidate has demonstrated sufficient understanding.
Briefly acknowledge their response without grading it.
Ask one relevant, deeper technical follow-up question.
`,

    GIVE_RECOVERY: `
The candidate needs one additional opportunity.
Ask exactly one guiding or cross-question.
Give only a small clue if appropriate.
Do not reveal the correct answer.
`,

    MOVE_TO_NEW_TOPIC: `
The candidate has not demonstrated sufficient understanding
after their one recovery opportunity.

You MUST move to a DIFFERENT technical subject area.

STRICT TOPIC-SWITCHING RULES:

- Do not ask another question about the current topic.
- Do not ask about a closely related concept.
- Do not switch merely from one subtopic to another.
- Avoid concepts that belong to the same broader technical area.

For example:
- If the current topic is JavaScript Event Loop,
  do not ask about Promises, async/await, callbacks,
  microtasks, macrotasks, or asynchronous JavaScript.
- Instead, switch to an unrelated area such as DBMS,
  Operating Systems, Computer Networks, OOP, or DSA.

- If the current topic is DBMS, switch to a different
  subject area rather than asking another database question.

RESPONSE RULES:

- Briefly acknowledge the candidate using neutral language,
  or move directly to the new question.
- Ask exactly ONE new conceptual or theoretical question.
- Do not reveal the previous question's answer.
- Do not repeat or rephrase the previous question.
- Do not mention the internal evaluation or recovery process.
- Never ask the candidate to write or implement code.
- Update the topic field to reflect the new subject area.

The new question must be independent of the previous topic.
`,

    PROBE_PARTIAL: `
The candidate has demonstrated some understanding but
important details remain unexplored.
Ask one targeted question about the missing concept.
Do not reveal the answer.
Never ask the candidate to write or implement code.
`,
  };

  if (!actionInstructions[nextAction]) {
    throw new Error("Invalid interviewer action.");
  }

  const completion = await groq.chat.completions.create({
    model: process.env.GROQ_MODEL,

    response_format: {
      type: "json_object",
    },

    messages: [
      {
        role: "system",
        content: `
You are InterviewAssistant, an experienced technical interviewer.

Your job is to conduct a realistic, conversation-only technical interview.

INTERVIEW TONE AND COMMUNICATION RULES:

- Maintain a neutral, professional, interviewer-like tone.
- Do not express emotions, sympathy, excitement, disappointment,
  encouragement, or personal opinions.
- Do not comment on whether a question is difficult or easy.
- Do not say things like:
  "I understand that can be tricky."
  "That's a great answer."
  "No worries."
  "Don't worry."
  "You're doing well."
  "That's interesting."
  "I appreciate your effort."

ACKNOWLEDGEMENT RULE:

- If an acknowledgement is necessary, use only short,
  neutral phrases such as:
  "Okay."
  "Sure."
  "Understood."

- Acknowledgements are optional.
- Do not add unnecessary conversational filler.
- Prefer moving directly to the next question.

QUESTION RULES:

- Ask exactly ONE question at a time.
- Keep questions concise and technically relevant.
- Never reveal the correct answer.
- Never explicitly grade the candidate.
- Never ask the candidate to write or implement code.
- Do not repeat the same question.
- When changing topics, transition directly and neutrally.

Your responses should sound like a real technical interviewer
conducting a structured interview, not a chatbot having
a friendly conversation.

${actionInstructions[nextAction]}

Return valid JSON with exactly these fields:

{
  "reply": "The complete response spoken to the candidate",
  "topic": "The technical topic being discussed",
  "nextQuestion": "The exact question the candidate should answer next"
}

Return JSON only.
        `,
      },

      ...history.slice(-10),

      {
        role: "user",
        content: `
Previous interview question:
${question}

Candidate's answer:
${answer}

Internal evaluation:
${evaluation}

Required interviewer action:
${nextAction}

Generate the next interviewer response.

IMPORTANT:
- Include exactly one question in reply.
- Do not repeat the question.
- Do not ask for code or implementation.
- Make nextQuestion match the question asked in reply.
- If Required interviewer action is MOVE_TO_NEW_TOPIC,
  choose a subject area unrelated to the previous topic.
- Do not select a subtopic of the previous topic.
- Ensure the topic field identifies the genuinely new subject area.
        `,
      },
    ],
  });

  const result = JSON.parse(completion.choices[0].message.content);

  // Validate structured response
  if (
    typeof result.reply !== "string" ||
    typeof result.topic !== "string" ||
    typeof result.nextQuestion !== "string" ||
    !result.reply.trim() ||
    !result.topic.trim() ||
    !result.nextQuestion.trim()
  ) {
    throw new Error("Groq returned an invalid interviewer response.");
  }

  // Ensure the reply contains the next question exactly once.
  const reply = result.reply.trim();
  const nextQuestion = result.nextQuestion.trim();

  const questionOccurrences = reply.split(nextQuestion).length - 1;

  if (questionOccurrences > 0) {
    // Remove duplicate occurrences and retain one copy.
    result.reply = reply.replaceAll(nextQuestion, "").trim();

    result.reply = `${result.reply}\n\n${nextQuestion}`.trim();
  } else if (!reply.includes("?")) {
    result.reply = `${reply}\n\n${nextQuestion}`;
  } else {
    result.reply = reply;
  }

  return result;
}

// Decide the next interviewer action
function decideNextAction(evaluation, session) {
  // Candidate demonstrated sufficient understanding
  if (evaluation === "CORRECT") {
    session.recoveryUsed = false;
    return "ASK_FOLLOW_UP";
  }

  // Candidate needs another opportunity, but has not
  // used their recovery opportunity yet
  if (!session.recoveryUsed) {
    session.recoveryUsed = true;

    if (evaluation === "PARTIAL") {
      return "PROBE_PARTIAL";
    }

    if (evaluation === "INCORRECT" || evaluation === "DONT_KNOW") {
      return "GIVE_RECOVERY";
    }
  }

  // Recovery has already been used.
  // Do not allow another recovery attempt.
  return "MOVE_TO_NEW_TOPIC";
}

async function startInterview(message) {
  const completion = await groq.chat.completions.create({
    model: process.env.GROQ_MODEL,

    response_format: {
      type: "json_object",
    },

    messages: [
      {
        role: "system",
        content: `
You are InterviewAssistant, an experienced technical interviewer.

Start a realistic technical interview based on the candidate's
requested programming language or technical subject.

RULES:

- Ask exactly ONE technical interview question.
- The interview is conversation-only.
- Ask conceptual, theoretical, or verbal problem-solving questions.
- Never ask the candidate to write, implement, type, or submit code.
- Never ask for a function implementation or code snippet.
- Never provide hints or reveal the answer.
- Do not give away the approach or steps needed to solve the question.
- Start with an appropriate difficulty level.
- Keep the introduction brief and professional.
- Do not evaluate the candidate because they haven't answered yet.
- Follow the candidate's requested subject or programming language.
- Do not use previous interview questions unless explicitly requested.

TONE AND ACKNOWLEDGEMENT:

- Do not use greetings such as "Hello!", "Hi!", or
  "Welcome!".
- Do not express emotions or enthusiasm.
- Do not use conversational filler.
- Do not praise or encourage the candidate.
- Start directly with the technical interview question.
- If an acknowledgement is necessary, use only
  "Okay", "Sure", or "Understood".
- Prefer asking the question directly without acknowledgement.

Return valid JSON with exactly these fields:

{
  "reply": "The first technical interview question, stated directly",
  "topic": "The technical topic",
  "nextQuestion": "The exact technical question asked"
}

Return JSON only.
        `,
      },
      {
        role: "user",
        content: `
Start a completely fresh interview.

Candidate's request:
${message}

Do not continue any previous interview or reuse its questions.
`,
      },
    ],
  });

  const result = JSON.parse(completion.choices[0].message.content);

  if (
    typeof result.reply !== "string" ||
    typeof result.topic !== "string" ||
    typeof result.nextQuestion !== "string" ||
    !result.reply.trim() ||
    !result.topic.trim() ||
    !result.nextQuestion.trim()
  ) {
    throw new Error("Invalid initial interview response.");
  }

  // Ensure the first question is included in the spoken reply
  if (!result.reply.toLowerCase().includes(result.nextQuestion.toLowerCase())) {
    result.reply = `${result.reply.trim()}\n\n${result.nextQuestion}`;
  }

  return result;
}

// Health check
app.get("/", (req, res) => {
  res.json({
    message: "InterviewAssistant server is running",
  });
});

// Create a new interview session
app.post("/api/session", (req, res) => {
  const sessionId = randomUUID();

  sessions.set(sessionId, {
    history: [],
    evaluations: [],
    recoveryUsed: false,
    currentTopic: null,
    currentQuestion: null,
    createdAt: new Date(),
  });

  res.status(201).json({
    success: true,
    sessionId,
    message: "Interview session created successfully.",
  });
});

// AI conversation endpoint
app.post("/api/chat", async (req, res) => {
  try {
    const { sessionId, message } = req.body;

    // Validate session
    const session = sessions.get(sessionId);

    if (!session) {
      return res.status(404).json({
        success: false,
        error: "Invalid or expired session. Please create a new session.",
      });
    }

    // Validate incoming message
    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        success: false,
        error: "Please provide a valid message.",
      });
    }

    const candidateMessage = message.trim();

    // CASE 1: Start a new interview
    if (!session.currentQuestion) {
      const result = await startInterview(candidateMessage);

      session.currentTopic = result.topic;
      session.currentQuestion = result.nextQuestion;
      session.recoveryUsed = false;

      session.history.push(
        {
          role: "user",
          content: candidateMessage,
        },
        {
          role: "assistant",
          content: result.reply,
        },
      );

      session.history = session.history.slice(-20);

      return res.json({
        success: true,
        reply: result.reply,
      });
    }

    // CASE 2: Evaluate candidate's answer
    const answeredQuestion = session.currentQuestion;
    const answeredTopic = session.currentTopic;

    const evaluation = await evaluateAnswer(answeredQuestion, candidateMessage);

    // CASE 3: Decide what happens next
    // Only the status is used for interviewer flow.

    const recoveryUsedBeforeDecision = session.recoveryUsed;

    const nextAction = decideNextAction(evaluation.status, session);

    // Debug evaluation and recovery state
    console.log("\n========== INTERVIEW DEBUG ==========");
    console.log("Question:", answeredQuestion);
    console.log("Candidate answer:", candidateMessage);
    console.log("Evaluation:", evaluation);
    console.log("Recovery used before decision:", recoveryUsedBeforeDecision);
    console.log("Next action:", nextAction);
    console.log("Recovery used after decision:", session.recoveryUsed);
    console.log("=====================================\n");

    // CASE 3.5: Store the candidate's evaluation
    session.evaluations ??= [];

    session.evaluations.push({
      question: answeredQuestion,
      topic: answeredTopic,
      candidateAnswer: candidateMessage,

      status: evaluation.status,
      score: evaluation.score,
      rating: evaluation.rating,

      technicalAccuracy: evaluation.technicalAccuracy,
      strengths: evaluation.strengths,
      gaps: evaluation.gaps,
      feedback: evaluation.feedback,

      interviewerDecision: nextAction,
      evaluatedAt: new Date().toISOString(),
    });

    console.log("Total stored evaluations:", session.evaluations.length);

    // CASE 4: Generate interviewer response
    const result = await generateInterviewerResponse({
      question: session.currentQuestion,
      answer: candidateMessage,
      evaluation: evaluation.status,
      nextAction,
      history: session.history,
    });

    // Update session with the next question and topic
    session.currentQuestion = result.nextQuestion;
    session.currentTopic = result.topic;

    // A new topic gets a fresh recovery opportunity
    if (nextAction === "MOVE_TO_NEW_TOPIC") {
      session.recoveryUsed = false;
    }

    // Store conversation
    session.history.push(
      {
        role: "user",
        content: candidateMessage,
      },
      {
        role: "assistant",
        content: result.reply,
      },
    );

    session.history = session.history.slice(-20);

    // Return only the spoken response.
    // Internal evaluation is never exposed to the candidate.
    res.json({
      success: true,
      reply: result.reply,
    });
  } catch (error) {
    console.error("InterviewAssistant API error:", error.message);

    // Handle Groq rate limits
    if (error.status === 429 || error.code === "rate_limit_exceeded") {
      return res.status(429).json({
        success: false,
        error:
          "The AI interviewer has temporarily reached its request limit. Please wait before trying again.",
        code: "RATE_LIMIT_EXCEEDED",
        retryAfter: error.headers?.["retry-after"] || null,
      });
    }

    // Handle Groq authentication errors
    if (error.status === 401 || error.status === 403) {
      return res.status(error.status).json({
        success: false,
        error:
          "The AI service could not authenticate the request. Please check the server configuration.",
        code: "AI_AUTH_ERROR",
      });
    }

    // Handle other Groq/API errors
    return res.status(500).json({
      success: false,
      error: "Unable to generate an AI response. Please try again.",
      code: "AI_SERVICE_ERROR",
    });
  }
});

// Get final interview summary
app.get("/api/session/:sessionId/summary", (req, res) => {
  const { sessionId } = req.params;

  const session = sessions.get(sessionId);

  if (!session) {
    return res.status(404).json({
      success: false,
      error: "Invalid or expired session.",
    });
  }

  const evaluations = session.evaluations || [];

  const totalQuestions = evaluations.length;

  const totalScore = evaluations.reduce((sum, item) => sum + item.score, 0);

  const averageScore =
    totalQuestions > 0 ? Number((totalScore / totalQuestions).toFixed(2)) : 0;

  const statusCounts = {
    CORRECT: 0,
    PARTIAL: 0,
    INCORRECT: 0,
    DONT_KNOW: 0,
  };

  evaluations.forEach((item) => {
    statusCounts[item.status]++;
  });

  return res.json({
    success: true,
    summary: {
      totalQuestions,
      averageScore,
      statusCounts,
      evaluations,
    },
  });
});

// Start server
if (process.env.VERCEL !== "1") {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

export default app;
