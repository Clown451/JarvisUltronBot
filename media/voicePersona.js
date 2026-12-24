const { GoogleGenAI } = require("@google/genai");

const DEFAULT_TTS_MODEL = process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
});

const VOICE_PROFILES = {
  jarvis: {
    model: DEFAULT_TTS_MODEL,
    direction:
      "Calm, composed, articulate assistant cadence. Crisp enunciation, measured pacing, polite and understated.",
    voiceName: "Puck",
  },
  ultron: {
    model: DEFAULT_TTS_MODEL,
    direction:
      "Cold, deliberate, slightly detached cadence. Longer pauses, low-energy inflection, authoritative and dry.",
    voiceName: "Fenrir",
  },
};

function normalizePersona(persona) {
  const key = String(persona || "jarvis").toLowerCase().trim();
  return Object.prototype.hasOwnProperty.call(VOICE_PROFILES, key) ? key : "jarvis";
}

function extractInlineAudio(response) {
  const parts = response?.candidates?.[0]?.content?.parts ?? [];
  for (const part of parts) {
    const data = part?.inlineData?.data;
    const mimeType = part?.inlineData?.mimeType;
    if (data && mimeType && mimeType.startsWith("audio/")) {
      return {
        buffer: Buffer.from(data, "base64"),
        mimeType,
      };
    }
  }
  return null;
}

async function synthesizePersonaSpeech(text, persona = "jarvis") {
  const normalized = normalizePersona(persona);
  const profile = VOICE_PROFILES[normalized];
  const cleanedText = String(text || "").trim();
  if (!cleanedText) {
    throw new Error("Cannot synthesize speech from empty text.");
  }

  const response = await ai.models.generateContent({
    model: profile.model,
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: profile.voiceName,
          },
        },
      },
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: [
              `Delivery style: ${profile.direction}`,
              "Read the following text aloud faithfully without adding commentary:",
              cleanedText,
            ].join("\n"),
          },
        ],
      },
    ],
  });

  const audio = extractInlineAudio(response);
  return {
    persona: normalized,
    model: profile.model,
    direction: profile.direction,
    buffer: audio?.buffer ?? null,
    mimeType: audio?.mimeType ?? null,
    rawResponse: response,
  };
}

module.exports = {
  VOICE_PROFILES,
  normalizePersona,
  synthesizePersonaSpeech,
};
