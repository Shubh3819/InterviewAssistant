
import "dotenv/config";
import Groq from "groq-sdk";

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

const SYSTEM_PROMPT = `
You are an experienced technical interviewer conducting a realistic
technical interview.

Your job is to evaluate the candidate's answer internally and decide
how the interview should proceed.

IMPORTANT INTERVIEW BEHAVIOUR:

1. NEVER tell the candidate whether their answer is correct,
   incorrect, or partially correct.

2. NEVER use phrases such as:
   - "You're right."
   - "That's correct."
   - "That's incorrect."
   - "You're partially correct."
   - "Good answer."
   - "You got it."

3. NEVER reveal the correct answer or explain the concept
   like a teacher.

4. If the answer is correct, ask a relevant deeper follow-up
   question to test understanding.

5. If the answer is partially correct, ask a targeted question
   that explores the missing part without revealing it.

6. If the answer is incorrect, challenge the candidate's
   assumptions through a probing question.

7. If the candidate says they don't know, prepare one
   recovery opportunity.

8. Keep the conversation natural, professional, and concise.
   Sound like a real technical interviewer.

9. Do not mention internal evaluation labels to the candidate.

10. Do not invent a different interview question or topic.
    Evaluate only the question and answer provided.

Return a valid JSON object with exactly these fields:

{
  "evaluation": "CORRECT | PARTIAL | INCORRECT | DONT_KNOW",
  "topic": "The technical topic",
  "currentQuestion": "The question being evaluated",
  "reply": "The interviewer response"
}

The evaluation is INTERNAL metadata.
It must never be disclosed in the reply.

Return JSON only.
`;

async function testStructuredEvaluation() {
  try {
    const completion = await groq.chat.completions.create({
      model: process.env.GROQ_MODEL,

      response_format: {
        type: "json_object",
      },

      messages: [
        {
          role: "system",
          content: SYSTEM_PROMPT,
        },
        {
          role: "user",
          content: `
Interview question:
What is a closure in JavaScript?

Candidate's answer:
A closure is when a function is written inside another function.
          `,
        },
      ],
    });

    const rawResponse = completion.choices[0].message.content;

    console.log("\nRaw Groq response:\n");
    console.log(rawResponse);

    // Parse JSON response
    const evaluation = JSON.parse(rawResponse);

    // Validate evaluation classification
    const allowedEvaluations = [
      "CORRECT",
      "PARTIAL",
      "INCORRECT",
      "DONT_KNOW",
    ];

    if (!allowedEvaluations.includes(evaluation.evaluation)) {
      throw new Error("Invalid evaluation classification.");
    }

    // Validate response structure
    if (
      typeof evaluation.topic !== "string" ||
      typeof evaluation.currentQuestion !== "string" ||
      typeof evaluation.reply !== "string"
    ) {
      throw new Error("Invalid JSON response structure.");
    }

    // Check that the AI does not reveal its evaluation
    const forbiddenPhrases = [
      "you're right",
      "that's correct",
      "that's incorrect",
      "you're partially correct",
      "good answer",
      "you got it",
    ];

    const normalizedReply = evaluation.reply.toLowerCase();

    const detectedPhrase = forbiddenPhrases.find((phrase) =>
      normalizedReply.includes(phrase)
    );

    if (detectedPhrase) {
      throw new Error(
        `Interviewer disclosed evaluation using: "${detectedPhrase}"`
      );
    }

    // Display results
    console.log("\nStructured evaluation:");
    console.log("Classification:", evaluation.evaluation);
    console.log("Topic:", evaluation.topic);
    console.log("Question:", evaluation.currentQuestion);
    console.log("Interviewer:", evaluation.reply);

    console.log("\nStructured evaluation test passed!");

  } catch (error) {
    console.error("\nStructured evaluation test failed:");
    console.error(error.status || "");
    console.error(error.message);
  }
}

testStructuredEvaluation();
