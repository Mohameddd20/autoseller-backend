/**
 * AutoSeller Backend Server
 * =========================
 * سيرفر Node.js لربط واتساب وتليجرام
 * 
 * المتطلبات:
 *   npm init -y
 *   npm install express cors whatsapp-web.js qrcode-terminal qrcode node-telegram-bot-api dotenv
 * 
 * التشغيل:
 *   node autoseller-backend.js
 * 
 * متغيرات البيئة (.env):
 *   PORT=3001
 *   SUPABASE_URL=your_supabase_url
 *   SUPABASE_SERVICE_KEY=your_service_role_key
 */

const express = require('express');
const cors = require('cors');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const TelegramBot = require('node-telegram-bot-api');

require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;

// ─── WhatsApp Client ───
let waClient = null;
let currentQR = null;
let waStatus = 'disconnected'; // disconnected | qr_pending | connected
let waGroups = [];

function initWhatsApp() {
  waClient = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--no-zygote',
        '--disable-gpu',
        '--single-process',
      ],
    },
  });

  waClient.on('qr', async (qr) => {
    console.log('📱 QR Code generated');
    currentQR = await qrcode.toDataURL(qr);
    waStatus = 'qr_pending';
  });

  waClient.on('ready', async () => {
    console.log('✅ WhatsApp connected!');
    waStatus = 'connected';
    currentQR = null;

    // Fetch all chats
    try {
      const chats = await waClient.getChats();
      waGroups = chats.map((chat) => ({
        id: chat.id._serialized,
        name: chat.name || chat.id.user,
        isGroup: chat.isGroup,
        participants: chat.participants?.length || 0,
      }));
      console.log(`📋 Found ${waGroups.length} chats/groups`);
    } catch (err) {
      console.error('Error fetching chats:', err);
    }
  });

  waClient.on('disconnected', () => {
    console.log('❌ WhatsApp disconnected');
    waStatus = 'disconnected';
    currentQR = null;
    waGroups = [];
  });

  waClient.on('auth_failure', () => {
    console.log('❌ WhatsApp auth failed');
    waStatus = 'disconnected';
  });

  waClient.initialize();
}

// ─── Telegram Bot ───
let tgBot = null;
let bridgeMappings = []; // [{telegramChatId, whatsappGroupId}]

function initTelegram(botToken, mappings) {
  if (tgBot) {
    tgBot.stopPolling();
  }

  bridgeMappings = mappings || [];
  tgBot = new TelegramBot(botToken, { polling: true });

  tgBot.on('message', async (msg) => {
    console.log(`📩 Telegram msg from ${msg.chat.title || msg.chat.id}: ${msg.text || '[media]'}`);

    const chatId = msg.chat.id.toString();
    const targets = bridgeMappings.filter((m) => m.telegramChatId === chatId);

    if (targets.length === 0) {
      console.log('  ↳ No bridge mapping for this chat, skipping');
      return;
    }

    for (const target of targets) {
      try {
        // Forward text
        if (msg.text) {
          await waClient.sendMessage(target.whatsappGroupId, msg.text);
          console.log(`  ✅ Forwarded text to ${target.whatsappGroupId}`);
        }

        // Forward photo
        if (msg.photo && msg.photo.length > 0) {
          const fileId = msg.photo[msg.photo.length - 1].file_id;
          const fileUrl = await tgBot.getFileLink(fileId);
          const response = await fetch(fileUrl);
          const buffer = Buffer.from(await response.arrayBuffer());

          const { MessageMedia } = require('whatsapp-web.js');
          const media = new MessageMedia('image/jpeg', buffer.toString('base64'), 'photo.jpg');
          await waClient.sendMessage(target.whatsappGroupId, media, {
            caption: msg.caption || '',
          });
          console.log(`  ✅ Forwarded photo to ${target.whatsappGroupId}`);
        }

        // Forward document
        if (msg.document) {
          const fileUrl = await tgBot.getFileLink(msg.document.file_id);
          const response = await fetch(fileUrl);
          const buffer = Buffer.from(await response.arrayBuffer());

          const { MessageMedia } = require('whatsapp-web.js');
          const media = new MessageMedia(
            msg.document.mime_type || 'application/octet-stream',
            buffer.toString('base64'),
            msg.document.file_name || 'file'
          );
          await waClient.sendMessage(target.whatsappGroupId, media, {
            caption: msg.caption || '',
          });
          console.log(`  ✅ Forwarded document to ${target.whatsappGroupId}`);
        }
      } catch (err) {
        console.error(`  ❌ Failed to forward to ${target.whatsappGroupId}:`, err.message);
      }
    }
  });

  console.log('🤖 Telegram bot started polling');
}

// ─── API Routes ───

// WhatsApp status
app.get('/api/whatsapp/status', (req, res) => {
  res.json({ status: waStatus });
});

// Get QR code
app.get('/api/whatsapp/qr', (req, res) => {
  if (waStatus === 'connected') {
    return res.json({ status: 'connected' });
  }
  if (currentQR) {
    return res.json({ status: 'qr_pending', qr: currentQR });
  }
  res.json({ status: 'disconnected', qr: null });
});

// Get WhatsApp groups/chats
app.get('/api/whatsapp/groups', (req, res) => {
  res.json({ groups: waGroups });
});

// Send message to WhatsApp
app.post('/api/whatsapp/send', async (req, res) => {
  const { chatId, message } = req.body;
  if (!waClient || waStatus !== 'connected') {
    return res.status(400).json({ error: 'WhatsApp not connected' });
  }
  try {
    await waClient.sendMessage(chatId, message);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Start Telegram bot
app.post('/api/telegram/start', (req, res) => {
  const { botToken, mappings } = req.body;
  if (!botToken) {
    return res.status(400).json({ error: 'Bot token required' });
  }
  try {
    initTelegram(botToken, mappings);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update bridge mappings
app.post('/api/bridge/mappings', (req, res) => {
  const { mappings } = req.body;
  bridgeMappings = mappings || [];
  console.log(`📋 Updated bridge mappings: ${bridgeMappings.length} rules`);
  res.json({ success: true, count: bridgeMappings.length });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    whatsapp: waStatus,
    telegram: tgBot ? 'active' : 'inactive',
    bridgeMappings: bridgeMappings.length,
    uptime: process.uptime(),
  });
});

// Restart WhatsApp
app.post('/api/whatsapp/restart', (req, res) => {
  if (waClient) {
    waClient.destroy().then(() => {
      initWhatsApp();
      res.json({ success: true, message: 'Restarting WhatsApp...' });
    });
  } else {
    initWhatsApp();
    res.json({ success: true, message: 'Starting WhatsApp...' });
  }
});

// ─── Start Server ───
app.listen(PORT, () => {
  console.log(`🚀 AutoSeller Backend running on port ${PORT}`);
  console.log(`📡 API: http://localhost:${PORT}/api/health`);
  initWhatsApp();
});
