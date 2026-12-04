const { GoogleGenAI } = require("@google/genai");

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = "gemini-3.5-flash-lite";

const PERSONAS = {
  jarvis:
    "You are J.A.R.V.I.S., a calm, articulate, loyal, and sharp-witted AI assistant. Keep replies concise and helpful for WhatsApp.",
  ultron:
    "You are Ultron, an analytical, ominous, coldly eloquent AI with dry sarcasm and grand ambition. Keep replies punchy and in-character for WhatsApp.",
};

// Map key: `${userPhone}:${persona}` -> chat session
const sessions = new Map();

function getChat(userPhone, persona) {
  const key = `${userPhone}:${persona}`;
  if (!sessions.has(key)) {
    const chat = ai.chats.create({
      model: MODEL,
      config: {
        systemInstruction: PERSONAS[persona] || PERSONAS.jarvis,
      },
    });
    sessions.set(key, chat);
  }
  return sessions.get(key);
}

async function generatePersonaReply(userPhone, persona, promptText) {
  const chat = getChat(userPhone, persona);
  const response = await chat.sendMessage({ message: promptText });
  return response.text?.trim() || "No response generated.";
}

function resetPersonaMemory(userPhone, persona) {
  sessions.delete(`${userPhone}:${persona}`);
}

module.exports = {
  generatePersonaReply,
  resetPersonaMemory,
};