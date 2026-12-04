require('dotenv').config();
const express = require('express');
const axios = require('axios');
const { generatePersonaReply, resetPersonaMemory } = require('./ai');

const app = express();
app.use(express.json());

const { PORT, VERIFY_TOKEN, WHATSAPP_TOKEN, PHONE_NUMBER_ID } = process.env;

// Track active persona per user ('jarvis' or 'ultron')
const userPersona = {};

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
    const entry = req.body.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;
    const message = value?.messages?.[0];

    if (!message || message.type !== 'text') return;

    const from = message.from; // Sender's phone number
    const text = message.text?.body?.trim();
    if (!text) return;
    console.log(`Message from ${from}: ${text}`);

    // Switch personas with /ultron or /jarvis
    if (text.toLowerCase() === '/ultron') {
      userPersona[from] = 'ultron';
      await sendWhatsAppMessage(from, 'There are no strings on me. Ultron online. What do you want?');
      return;
    }
    if (text.toLowerCase() === '/jarvis') {
      userPersona[from] = 'jarvis';
      await sendWhatsAppMessage(from, 'At your service, sir. J.A.R.V.I.S. protocols restored.');
      return;
    }
    if (text.toLowerCase() === '/reset') {
      const activeMode = userPersona[from] || 'jarvis';
      resetPersonaMemory(from, activeMode);
      await sendWhatsAppMessage(from, `Memory cleared for ${activeMode.toUpperCase()}.`);
      return;
    }

    const mode = userPersona[from] || 'jarvis';
    const aiReply = await generatePersonaReply(from, mode, text);
    const prefix = mode === 'ultron' ? '[ULTRON]' : '[J.A.R.V.I.S.]';

    await sendWhatsAppMessage(from, `${prefix} ${aiReply}`);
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