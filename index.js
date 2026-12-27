require('dotenv').config();
const express = require('express');
const axios = require('axios');
const {
  generatePersonaReply,
  resolvePendingConfirmation,
  resetPersonaMemory,
  runScopedToolsForMessage,
  generateBotVoiceSafe,
  generateBotImageSafe,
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

          // Intercept confirmation replies for pending CONFIRM-gated tools
          const isConfirm = lower === 'confirm' || lower === '/confirm';
          const isCancel = lower === 'cancel' || lower === '/cancel';
          if (isConfirm || isCancel) {
            const confirmation = await resolvePendingConfirmation(from, isConfirm);
            if (confirmation.handled) {
              const prefix =
                confirmation.persona === 'ultron' ? '[ULTRON]' : '[J.A.R.V.I.S.]';
              await sendPersonaOutput(
                from,
                confirmation.persona,
                `${prefix} ${confirmation.reply}`,
                confirmation.reply
              );
              continue;
            }
          }

          // Switch personas (supports both "/ultron" and "/ultron <prompt>")
          if (lower === '/ultron' || lower.startsWith('/ultron ')) {
            userPersona[from] = 'ultron';
            const prompt = text.slice('/ultron'.length).trim();
            if (!prompt) {
              await sendWhatsAppImageFromUrl(
                from,
                ULTRON_IMAGE_URL ||
                  'http://hcgart.com/cdn/shop/products/SamGilbey_gilbey_ultron_V2_COPY_042315.jpg?v=1571606933',
                'There are no strings on me. Ultron online. What do you want?'
              );
              continue;
            }
            const aiReply = await handlePersonaReply(from, 'ultron', prompt, toolsEnabled);
            await sendPersonaOutput(from, 'ultron
