const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || "v27.0";

function assertConfig({ phoneNumberId, token }) {
  if (!phoneNumberId || !token) {
    throw new Error("Missing WhatsApp phoneNumberId or access token.");
  }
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

  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("file", new Blob([buffer], { type: mimeType }), filename);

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
    throw new Error(
      "WhatsApp media upload succeeded without returning a media id."
    );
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
