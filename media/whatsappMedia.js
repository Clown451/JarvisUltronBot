const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || "v27.0";

function assertConfig({ phoneNumberId, token }) {
  if (!phoneNumberId || !token) {
    throw new Error("Missing WhatsApp phoneNumberId or access token.");
  }
}

function parseSampleRate(mimeType = "", fallback = 24000) {
  const match = String(mimeType).match(/rate=(\d+)/i);
  const parsed = match ? Number(match[1]) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function pcmToWavBuffer(pcmBuffer, sampleRate = 24000, channels = 1, bitDepth = 16) {
  const byteRate = (sampleRate * channels * bitDepth) / 8;
  const blockAlign = (channels * bitDepth) / 8;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // Linear PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function normalizeAudioForWhatsApp(buffer, mimeType = "", filename = "media.bin") {
  const lower = String(mimeType || "").toLowerCase();
  const isPcm = lower.includes("audio/l16") || lower.includes("audio/pcm");
  if (!isPcm) {
    return { buffer, mimeType, filename };
  }

  const sampleRate = parseSampleRate(lower, 24000);
  const wavBuffer = pcmToWavBuffer(buffer, sampleRate, 1, 16);
  const baseName = filename.replace(/\.[^.]+$/, "") || "voice";
  return {
    buffer: wavBuffer,
    mimeType: "audio/wav",
    filename: `${baseName}.wav`,
  };
}

async function uploadWhatsAppMedia({
  phoneNumberId,
  token,
  buffer,
  mimeType,
  filename = "media.bin",
}) {
  assertConfig({ phoneNumberId, token });
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Media buffer must be a non-empty Buffer.");
  }

  const normalized = normalizeAudioForWhatsApp(buffer, mimeType, filename);
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append(
    "file",
    new Blob([normalized.buffer], { type: normalized.mimeType }),
    normalized.filename
  );

  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/media`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    const details = await res.text();
    throw new Error(`WhatsApp media upload failed (${res.status}): ${details}`);
  }
  const data = await res.json();
  if (!data?.id) {
    throw new Error("WhatsApp media upload succeeded without returning a media id.");
  }
  return data.id;
}

async function sendWhatsAppText({ phoneNumberId, token, to, body }) {
  assertConfig({ phoneNumberId, token });
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { body },
    }),
  });
  if (!res.ok) {
    const details = await res.text();
    throw new Error(`WhatsApp text send failed (${res.status}): ${details}`);
  }
  return res.json();
}

async function sendWhatsAppImage({
  phoneNumberId,
  token,
  to,
  mediaId,
  caption = "",
}) {
  assertConfig({ phoneNumberId, token });
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "image",
      image: {
        id: mediaId,
        ...(caption ? { caption } : {}),
      },
    }),
  });
  if (!res.ok) {
    const details = await res.text();
    throw new Error(`WhatsApp image send failed (${res.status}): ${details}`);
  }
  return res.json();
}

async function sendWhatsAppAudio({ phoneNumberId, token, to, mediaId }) {
  assertConfig({ phoneNumberId, token });
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "audio",
      audio: { id: mediaId },
    }),
  });
  if (!res.ok) {
    const details = await res.text();
    throw new Error(`WhatsApp audio send failed (${res.status}): ${details}`);
  }
  return res.json();
}

module.exports = {
  uploadWhatsAppMedia,
  sendWhatsAppText,
  sendWhatsAppImage,
  sendWhatsAppAudio,
};
