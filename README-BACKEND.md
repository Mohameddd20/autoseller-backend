# AutoSeller Backend

## التثبيت السريع

```bash
# 1. ثبّت المكتبات
npm install

# 2. شغّل السيرفر
npm start
```

## النشر على Railway (مجاني)

1. أنشئ حساب على [railway.app](https://railway.app)
2. أنشئ مشروع جديد → Deploy from GitHub أو اسحب الملفات
3. أضف المتغيرات:
   - `PORT`: 3001
4. السيرفر سيبدأ تلقائياً

## النشر على Render (مجاني)

1. أنشئ حساب على [render.com](https://render.com)
2. أنشئ Web Service → اختر Node
3. Build Command: `npm install`
4. Start Command: `npm start`

## الـ API Endpoints

| Method | Path | الوصف |
|--------|------|-------|
| GET | `/api/health` | حالة السيرفر |
| GET | `/api/whatsapp/status` | حالة واتساب |
| GET | `/api/whatsapp/qr` | QR Code للربط |
| GET | `/api/whatsapp/groups` | قائمة المجموعات |
| POST | `/api/whatsapp/send` | إرسال رسالة |
| POST | `/api/telegram/start` | تشغيل بوت تليجرام |
| POST | `/api/bridge/mappings` | تحديث خرائط الربط |
| POST | `/api/whatsapp/restart` | إعادة تشغيل واتساب |

## ملاحظات مهمة

- **Chromium مطلوب**: whatsapp-web.js يحتاج Puppeteer/Chromium
- على Railway/Render يتم تثبيته تلقائياً
- على VPS: `apt install chromium-browser`
- الجلسة محفوظة محلياً (لا تحتاج مسح QR كل مرة)
