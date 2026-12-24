require('dotenv').config();
const express = require('express');
const axios = require('axios');
const { generatePersonaReply, resetPersonaMemory } = require('./ai');

const app = express();
app.use(express.json());

const { PORT, VERIFY_TOKEN, WHATSAPP_TOKEN, PHONE_NUMBER_ID } = process.env;

// Track active persona per user ('jarvis' or 'ultron')
const userPersona = {};

// Deduplicate retried Meta webhook deliveries (kept in RAM)
const seenMessageIds = new Set();
function markIfNewMessage(id) {
  if (!id) return true;
  if (seenMessageIds.has(id)) return false;
  seenMessageIds.add(id);
  if (seenMessageIds.size > 2000) {
    const oldest = seenMessageIds.values().next().value;
    seenMessageIds.delete(oldest);
  }
  return true;
}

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
  // Acknowledge immediately so Meta doesn't retry
  res.sendStatus(200);

  try {
    const entries = req.body?.entry || [];
    for (const entry of entries) {
      for (const change of entry?.changes || []) {
        const value = change?.value;
        for (const message of value?.messages || []) {
          if (!message || message.type !== 'text') continue;
          if (!markIfNewMessage(message.id)) continue;

          const from = message.from;
          const text = message.text?.body?.trim();
          if (!text || from === PHONE_NUMBER_ID) continue;

          console.log(`Message from ${from}: ${text}`);
          const lower = text.toLowerCase();

          // Switch personas (supports both "/ultron" and "/ultron <prompt>")
          if (lower === '/ultron' || lower.startsWith('/ultron ')) {
            userPersona[from] = 'ultron';
            const prompt = text.slice('/ultron'.length).trim();
            if (!prompt) {
              await sendWhatsAppImage(
                from,
                'https://example.com/ultron-dp.jpg',
                'There are no strings on me. Ultron online. What do you want?'
              );
              continue;
            }
            const aiReply = await generatePersonaReply(from, 'ultron', prompt);
            await sendWhatsAppMessage(from, `[ULTRON] ${aiReply}`);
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
            const aiReply = await generatePersonaReply(from, 'jarvis', prompt);
            await sendWhatsAppMessage(from, `[J.A.R.V.I.S.] ${aiReply}`);
            continue;
          }

          if (lower === '/reset') {
            const activeMode = userPersona[from] || 'jarvis';
            resetPersonaMemory(from, activeMode);
            await sendWhatsAppMessage(from, `Memory cleared for ${activeMode.toUpperCase()}.`);
            continue;
          }

          // Default: plain non-command messages still go to AI
          const mode = userPersona[from] || 'jarvis';
          const aiReply = await generatePersonaReply(from, mode, text);
          const prefix = mode === 'ultron' ? '[ULTRON]' : '[J.A.R.V.I.S.]';

          await sendWhatsAppMessage(from, `${prefix} ${aiReply}`);
        }
      }
    }
  } catch (err) {
    console.error('Error handling message:', err.response?.data || err.message || err);
  }
});

// Helper function to send a reply via Meta Cloud API
async function sendWhatsAppMessage(to, bodyText) {
  try {
    await axios.post(
      `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`,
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

app.listen(PORT || 3000, () => console.log(`Server running on port ${PORT || 3000}`));
