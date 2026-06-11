import express from "express";
import { fileURLToPath } from "url";
import path from "path";
import {
  aiStats, botEnabled, setBotEnabled, logOperation,
  resetDailyStatsIfNeeded, AI_MODEL, client,
} from "../bot.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = 5000;

const DASHBOARD_SECRET = process.env.DASHBOARD_SECRET || "ghim-admin-2024";
const OWNER_IDS = (process.env.OWNER_IDS || "").split(",").map(s => s.trim()).filter(Boolean);

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function authMiddleware(req, res, next) {
  const key = req.headers["x-dashboard-key"] || req.query.key;
  if (key !== DASHBOARD_SECRET) {
    return res.status(401).json({ error: "غير مصرح" });
  }
  next();
}

app.get("/api/stats", authMiddleware, (req, res) => {
  resetDailyStatsIfNeeded();
  const avgResponse = aiStats.responseTimes.length
    ? Math.round(aiStats.responseTimes.reduce((a, b) => a + b, 0) / aiStats.responseTimes.length)
    : 0;

  const isOnline = client?.ws?.status === 0;

  res.json({
    totalTokensToday: aiStats.totalTokensToday,
    dailyLimit: aiStats.dailyLimit,
    usagePercent: Math.min(100, ((aiStats.totalTokensToday / aiStats.dailyLimit) * 100).toFixed(1)),
    successRequests: aiStats.successRequests,
    failedRequests: aiStats.failedRequests,
    rateLimitErrors: aiStats.rateLimitErrors,
    uniqueUsers: aiStats.uniqueUsers.size,
    avgResponseTime: avgResponse,
    model: AI_MODEL,
    apiStatus: isOnline ? "online" : "offline",
    botEnabled,
    botOnline: isOnline,
    hourlyRequests: aiStats.hourlyRequests,
    hourlyTokens: aiStats.hourlyTokens,
    hourlyErrors: aiStats.hourlyErrors,
    operationLog: aiStats.operationLog.slice(0, 20),
    lastReset: aiStats.lastReset,
  });
});

app.post("/api/bot/start", authMiddleware, (req, res) => {
  if (botEnabled) return res.json({ success: false, message: "البوت يعمل بالفعل" });
  setBotEnabled(true);
  logOperation("Bot started via dashboard");
  console.log("[Dashboard] Bot started");
  res.json({ success: true, message: "تم تشغيل البوت ✅" });
});

app.post("/api/bot/stop", authMiddleware, (req, res) => {
  if (!botEnabled) return res.json({ success: false, message: "البوت متوقف أصلاً" });
  setBotEnabled(false);
  logOperation("Bot stopped via dashboard");
  console.log("[Dashboard] Bot stopped");
  res.json({ success: true, message: "تم إيقاف البوت ⏸️" });
});

app.post("/api/stats/reset", authMiddleware, (req, res) => {
  aiStats.totalTokensToday = 0;
  aiStats.successRequests = 0;
  aiStats.failedRequests = 0;
  aiStats.rateLimitErrors = 0;
  aiStats.uniqueUsers = new Set();
  aiStats.responseTimes = [];
  aiStats.hourlyRequests = new Array(24).fill(0);
  aiStats.hourlyTokens = new Array(24).fill(0);
  aiStats.hourlyErrors = new Array(24).fill(0);
  logOperation("Statistics reset via dashboard");
  console.log("[Dashboard] Stats reset");
  res.json({ success: true, message: "تم إعادة تعيين الإحصائيات ✅" });
});

app.get(/.*/, (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`🖥️  Dashboard running on port ${PORT}`);
});
