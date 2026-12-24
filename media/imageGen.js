const { GoogleGenAI } = require("@google/genai");

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const DEFAULT_IMAGE_MODEL =
  process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-3";

async function generateImageBuffer(
  prompt,
  { model = DEFAULT_IMAGE_MODEL, aspectRatio } = {}
) {
  const cleanedPrompt = String(prompt || "").trim();
  if (!cleanedPrompt) {
    throw new Error("Cannot generate an image from an empty prompt.");
  }

  const config = aspectRatio ? { imageConfig: { aspectRatio } } : undefined;

  const response = await ai.models.generateContent({
    model,
    contents: cleanedPrompt,
    ...(config ? { config } : {}),
  });

  const parts = response?.candidates?.[0]?.content?.parts ?? [];
  const imagePart = parts.find(
    (part) =>
      part?.inlineData?.data && part?.inlineData?.mimeType?.startsWith("image/")
  );

  if (!imagePart) {
    const textFallback = parts
      .map((part) => part?.text)
      .filter(Boolean)
      .join(" ")
      .trim();
    throw new Error(
      textFallback
        ? `Model returned text instead of an image: ${textFallback}`
        : "No inline image returned by model."
    );
  }

  const mimeType = imagePart.inlineData.mimeType || "image/png";
  const extension =
    mimeType.includes("jpeg") || mimeType.includes("jpg")
      ? "jpg"
      : mimeType.includes("webp")
        ? "webp"
        : "png";

  return {
    model,
    buffer: Buffer.from(imagePart.inlineData.data, "base64"),
    mimeType,
    filename: `jarvis-ultron.${extension}`,
  };
}

module.exports = { generateImageBuffer };
