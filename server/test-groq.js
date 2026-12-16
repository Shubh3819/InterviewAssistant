import "dotenv/config";
import Groq from "groq-sdk";

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

async function testGroq() {
  try {
    const response = await groq.chat.completions.create({
      model: process.env.GROQ_MODEL,
      messages: [
        {
          role: "system",
          content:
            "You are InterviewAssistant, a friendly technical interviewer. Keep your answers concise.",
        },
        {
          role: "user",
          content: "Ask me one beginner-level JavaScript interview question.",
        },
      ],
    });

    console.log("\nGroq response:\n");
    console.log(response.choices[0].message.content);
  } catch (error) {
    console.error("Groq API error:");

    console.error(error.status || "");
    console.error(error.message);
  }
}

testGroq();