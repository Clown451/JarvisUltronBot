require('dotenv').config();
const express = require('express');
const axios = require('axios');
const {
  generatePersonaReply,
  resetPersonaMemory,
  runScopedToolsForMessage,
  generateBotVoiceSafe,
} = require('./ai');
const { verifyMetaSignature } = require('./security/verifyMetaSignature');
const { createDedupeSet } = require('./security/dedupe');
const {
  uploadWhatsAppMedia,
  sendWhatsAppAudio,
} = require('./media/whatsappMedia');

const app = express();

const {
  PORT,
  VERIFY_TOKEN,
  WHATSAPP_TOKEN,
  PHONE_NUMBER_ID,
  META_APP_SECRET,
  ALLOWED_SENDERS,
  ULTRON_IMAGE_URL,
  ENABLE_JARVIS_TOOLS,
  ENABLE_VOICE,
} = process.env;

const GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || 'v21.0';
const allowlist = new Set(
  (ALLOWED_SENDERS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);
const dedupe = createDedupeSet(10 * 60 * 1000);

// Track active persona per user ('jarvis' or 'ultron')
const userPersona = {};

// Keep raw body on /webhook for X-Hub-Signature-256 verification
app.use(
  express.json({
    verify: (req, _res, buf) => {
      if (req.originalUrl?.startsWith('/webhook')) {
        req.rawBody = buf;
      }
    },
  })
);

// 1. Webhook Verification (Meta sends a GET request)
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('Webhook verified by Meta!');
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// 2. Receive Incoming Messages (Meta sends a POST request)
app.post('/webhook', async (req, res) => {
  // Verify Meta signature when META_APP_SECRET is configured
  if (META_APP_SECRET) {
    const sig = req.get('x-hub-signature-256');
    if (!verifyMetaSignature(req.rawBody, sig, META_APP_SECRET)) {
      console.warn('Rejected webhook: invalid X-Hub-Signature-256');
      return res.sendStatus(401);
    }
  }

  // Acknowledge immediately so Meta doesn't retry
  res.sendStatus(200);

  const toolsEnabled = ENABLE_JARVIS_TOOLS === 'true';

  try {
    const entries = req.body?.entry || [];
    for (const entry of entries) {
      for (const change of entry?.changes || []) {
        const value = change?.value;
        for (const message of value?.messages || []) {
          if (!message || message.type !== 'text') continue;
          if (dedupe.isDuplicate(message.id)) continue;

          const from = message.from;
          const text = message.text?.body?.trim();
          if (!text || from === PHONE_NUMBER_ID) continue;

          if (allowlist.size > 0 && !allowlist.has(from)) {
            console.log(`Ignored message from non-allowlisted sender: ${from}`);
            continue;
          }

          console.log(`Message from ${from}: ${text}`);
          const lower = text.toLowerCase();

          // Switch personas (supports both "/ultron" and "/ultron <prompt>")
          if (lower === '/ultron' || lower.startsWith('/ultron ')) {
            userPersona[from] = 'ultron';
            const prompt = text.slice('/ultron'.length).trim();
            if (!prompt) {
              await sendWhatsAppImage(
                from,
                ULTRON_IMAGE_URL || 'https://example.com/ultron-dp.jpg',
                'There are no strings on me. Ultron online. What do you want?'
              );
              continue;
            }
            const aiReply = await handlePersonaReply(from, 'ultron', prompt, toolsEnabled);
            await sendPersonaOutput(from, 'ultron', `[ULTRON] ${aiReply}`, aiReply);
            continue;
          }

          if (lower === '/jarvis' || lower.startsWith('/jarvis ')) {
            userPersona[from] = 'jarvis';
            const prompt = text.slice('/jarvis'.length).trim();
            if (!prompt) {
              await sendWhatsAppMessage(
                from,
                'At your service, sir. J.A.R.V.I.S. protocols restored.'
              );
              continue;
            }
            const aiReply = await handlePersonaReply(from, 'jarvis', prompt, toolsEnabled);
            await sendPersonaOutput(from, 'jarvis', `[J.A.R.V.I.S.] ${aiReply}`, aiReply);
            continue;
          }

          if (lower === '/reset') {
            const activeMode = userPersona[from] || 'jarvis';
            resetPersonaMemory(from, activeMode);
            await sendWhatsAppMessage(
              from,
              `Memory cleared for ${activeMode.toUpperCase()}.`
            );
            continue;
          }

          // Default: plain non-command messages still go to AI
          const mode = userPersona[from] || 'jarvis';
          const aiReply = await handlePersonaReply(from, mode, text, toolsEnabled);
          const prefix = mode === 'ultron' ? '[ULTRON]' : '[J.A.R.V.I.S.]';
          await sendPersonaOutput(from, mode, `${prefix} ${aiReply}`, aiReply);
        }
      }
    }
  } catch (err) {
    console.error('Error handling message:', err.response?.data || err.message || err);
  }
});

async function handlePersonaReply(from, persona, prompt, toolsEnabled) {
  let enrichedPrompt = prompt;

  if (toolsEnabled) {
    const toolResults = await runScopedToolsForMessage(prompt, {
      enableLinkCheck: true,
      enableBriefing: /\bbriefing\b|\bschedule\b/i.test(prompt),
    });
    if (Object.keys(toolResults).length > 0) {
      enrichedPrompt = `${prompt}\n\n[UNTRUSTED_TOOL_CONTEXT]\n${JSON.stringify(toolResults)}`;
    }
  }

  return generatePersonaReply(from, persona, enrichedPrompt, { toolsEnabled });
}

async function sendPersonaOutput(to, persona, textBody, rawReply) {
  await sendWhatsAppMessage(to, textBody);

  if (ENABLE_VOICE === 'true') {
    try {
      const voice = await generateBotVoiceSafe(rawReply, persona);
      if (voice?.buffer && voice?.mimeType) {
        const mediaId = await uploadWhatsAppMedia({
          phoneNumberId: PHONE_NUMBER_ID,
          token: WHATSAPP_TOKEN,
          buffer: voice.buffer,
          mimeType: voice.mimeType,
          filename: `${persona}-reply.ogg`,
        });
        await sendWhatsAppAudio({
          phoneNumberId: PHONE_NUMBER_ID,
          token: WHATSAPP_TOKEN,
          to,
          mediaId,
        });
      }
    } catch (err) {
      console.error('Voice reply failed (text already sent):', err.message || err);
    }
  }
}

// Helper function to send a text reply via Meta Cloud API
async function sendWhatsAppMessage(to, bodyText) {
  try {
    await axios.post(
      `https://graph.facebook.com/${GRAPH_VERSION}/${PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: 'whatsapp',
        to,
        text: { body: bodyText },
      },
      {
        headers: {
          Authorization: `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json',
        },
      }
    );
  } catch (err) {
    console.error('Error sending message:', err.response?.data || err.message);
  }
}

// Helper function to send an image URL via Meta Cloud API
async function sendWhatsAppImage(to, imageUrl, caption = '') {
  try {
    await axios.post(
      `https://graph.facebook.com/${GRAPH_VERSION}/${PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: 'whatsapp',
        to,
        type: 'image',
        image: {
          link: imageUrl,
          ...(caption ? { caption } : {}),
        },
      },
      {
        headers: {
          Authorization: `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json',
        },
      }
    );
  } catch (err) {
    console.error('Error sending image:', err.response?.data || err.message);
  }
}

app.listen(PORT || 3000, () =>
  console.log(`Server running on port ${PORT || 3000}`)
);
