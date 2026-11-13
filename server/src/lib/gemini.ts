import { GoogleGenAI } from "@google/genai";
import { env } from "../env";

export class AiUnavailableError extends Error {}

const ai = env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }) : null;

// Gemini se JSON mangta hai. Output pe bharosa nahi karte, use caller Zod se check karta hai.
export async function generateJson(prompt: string): Promise<unknown> {
  if (!ai) throw new AiUnavailableError("GEMINI_API_KEY is not set");

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("AI request timed out")), 45_000);
  });

  try {
    const response = await Promise.race([
      ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: prompt,
        config: { responseMimeType: "application/json", temperature: 0.4 },
      }),
      timeout,
    ]);
    if (!response.text) throw new Error("Empty AI response");
    return JSON.parse(response.text);
  } finally {
    clearTimeout(timer);
  }
}