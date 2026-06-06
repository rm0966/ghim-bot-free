# Ghim🌧 — Discord Personal Assistant Bot

بوت مساعدة شخصية ذكية على Discord.

## التثبيت

```bash
npm install
cp .env.example .env
# عدّل .env وحط التوكن والمفاتيح
npm start
```

## المتطلبات

- Node.js 18+
- توكن بوت Discord
- مفتاح OpenAI API

## إعداد Discord

1. افتح https://discord.com/developers/applications
2. أنشئ تطبيق ← **Bot** ← **Add Bot**
3. فعّل **Message Content Intent** و **Server Members Intent**
4. انسخ التوكن وحطه في `.env`

## الأوامر

| الأمر | الوصف |
|-------|--------|
| `/chat` | تكلم البوت |
| `/private` | محادثة خاصة 🔒 |
| `/summarize` | لخّص أي نص |
| `/remind` | تذكير بعد وقت معين |
| `/note` | حفظ وإدارة الملاحظات |
| `/history` | آخر المحادثات |
| `/clear` | مسح سجل المحادثة |
| `/nickname` | إضافة ألقاب تنشّط البوت |
| `/ping` | التحقق من الاتصال |

## الميزات

- يرد في DM دائماً
- يرد في السيرفر لما تذكره أو تكتب "ghim" أو "غيم"
- يتذكر آخر 20 رسالة لكل مستخدم
- يرد بنفس لغة المستخدم (عربي أو إنجليزي)
