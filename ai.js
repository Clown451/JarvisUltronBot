const { GoogleGenAI } = require("@google/genai");

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

const PERSONAS = {
  jarvis:
    "You are J.A.R.V.I.S., a calm, articulate, loyal, and sharp-witted AI assistant. Keep replies concise and helpful for WhatsApp.",
  ultron:
    "You are Ultron, an analytical, ominous, coldly eloquent AI with dry sarcasm and grand ambition. Keep replies punchy and in-character for WhatsApp.",
};

// Map key: `${userPhone}:${persona}` -> chat session
const sessions = new Map();

function getChat(userPhone, persona) {
  const safePersona = PERSONAS[persona] ? persona : "jarvis";
  const key = `${userPhone}:${safePersona}`;
  if (!sessions.has(key)) {
    const chat = ai.chats.create({
      model: MODEL,
      config: {
        systemInstruction: PERSONAS[safePersona],
      },
    });
    sessions.set(key, chat);
  }
  return sessions.get(key);
}

async function generatePersonaReply(userPhone, persona, promptText) {
  const safePersona = PERSONAS[persona] ? persona : "jarvis";
  try {
    const chat = getChat(userPhone, safePersona);
    const response = await chat.sendMessage({ message: promptText });
    return response.text?.trim() || "No response generated.";
  } catch (err) {
    // Drop a potentially broken session so the next message starts fresh
    sessions.delete(`${userPhone}:${safePersona}`);
    console.error("Gemini reply error:", err?.status || err?.message || err);
    throw err;
  }
}

function resetPersonaMemory(userPhone, persona) {
  const safePersona = PERSONAS[persona] ? persona : "jarvis";
  sessions.delete(`${userPhone}:${safePersona}`);
}

module.exports = {
  generatePersonaReply,
  resetPersonaMemory,
};
