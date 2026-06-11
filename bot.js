import {
  Client, GatewayIntentBits, Events, REST, Routes,
  SlashCommandBuilder, ActivityType, InteractionType, EmbedBuilder,
} from "discord.js";
import Groq from "groq-sdk";
import "dotenv/config";

export const SYSTEM_PROMPT = `أنتِ Ghim🌧، مساعدة شخصية ذكية ولطيفة. تتكلمين بعربي طبيعي، تستخدمين الإيموجي باعتدال، وتتذكرين سياق المحادثة. إذا سُئِلتِ عن اسمك: "أنا Ghim🌧، مساعدتك!" تتكيفين مع لغة المستخدم. لا تذكري أنك نموذج ذكاء اصطناعي.`;

export const AI_MODEL = "llama-3.1-8b-instant";
export const MAX_HISTORY = 5;
export const MAX_TOKENS = 200;

export const conversationHistory = new Map();
export const userNotes = new Map();
export const botTriggers = new Set(["ghim", "غيم", "قيم"]);

export let botEnabled = true;
export let botStartTime = Date.now();

export const aiStats = {
  totalTokensToday: 0,
  dailyLimit: 14400,
  successRequests: 0,
  failedRequests: 0,
  rateLimitErrors: 0,
  uniqueUsers: new Set(),
  responseTimes: [],
  hourlyRequests: new Array(24).fill(0),
  hourlyTokens: new Array(24).fill(0),
  hourlyErrors: new Array(24).fill(0),
  lastReset: new Date().toDateString(),
  operationLog: [],
};

export function resetDailyStatsIfNeeded() {
  const today = new Date().toDateString();
  if (aiStats.lastReset !== today) {
    aiStats.totalTokensToday = 0;
    aiStats.successRequests = 0;
    aiStats.failedRequests = 0;
    aiStats.rateLimitErrors = 0;
    aiStats.uniqueUsers = new Set();
    aiStats.responseTimes = [];
    aiStats.hourlyRequests = new Array(24).fill(0);
    aiStats.hourlyTokens = new Array(24).fill(0);
    aiStats.hourlyErrors = new Array(24).fill(0);
    aiStats.lastReset = today;
  }
}

export function logOperation(action) {
  aiStats.operationLog.unshift({ action, timestamp: Date.now() });
  if (aiStats.operationLog.length > 50) aiStats.operationLog.pop();
}

export function setBotEnabled(val) { botEnabled = val; }

const COMMANDS = [
  new SlashCommandBuilder()
    .setName("chat").setDescription("كلمي Ghim🌧 وهي ترد عليك")
    .addStringOption(o => o.setName("message").setDescription("رسالتك").setRequired(true)),
  new SlashCommandBuilder()
    .setName("private").setDescription("كلمي Ghim🌧 بشكل خاص 🔒")
    .addStringOption(o => o.setName("message").setDescription("رسالتك الخاصة").setRequired(true)),
  new SlashCommandBuilder()
    .setName("summarize").setDescription("لخّصي لي نص 📄")
    .addStringOption(o => o.setName("text").setDescription("النص").setRequired(true)),
  new SlashCommandBuilder()
    .setName("remind").setDescription("ذكّريني بشيء ⏰")
    .addStringOption(o => o.setName("message").setDescription("وش أذكّرك؟").setRequired(true))
    .addIntegerOption(o => o.setName("minutes").setDescription("بعد كم دقيقة؟").setRequired(true).setMinValue(1).setMaxValue(1440)),
  new SlashCommandBuilder()
    .setName("note").setDescription("احفظ ملاحظة 📝")
    .addSubcommand(s => s.setName("add").setDescription("أضف ملاحظة").addStringOption(o => o.setName("text").setDescription("نص الملاحظة").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("اعرض ملاحظاتك"))
    .addSubcommand(s => s.setName("delete").setDescription("احذف ملاحظة").addIntegerOption(o => o.setName("number").setDescription("رقم الملاحظة").setRequired(true).setMinValue(1))),
  new SlashCommandBuilder().setName("history").setDescription("شوف آخر محادثاتك 💬"),
  new SlashCommandBuilder().setName("clear").setDescription("امسح سجل المحادثة 🗑️"),
  new SlashCommandBuilder().setName("help").setDescription("شوف كل الأوامر 📋"),
  new SlashCommandBuilder()
    .setName("nickname").setDescription("أضف أو احذف ألقاب تنشّط البوت 💬")
    .addSubcommand(s => s.setName("add").setDescription("أضف لقب").addStringOption(o => o.setName("name").setDescription("اللقب").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("شوف الألقاب"))
    .addSubcommand(s => s.setName("remove").setDescription("احذف لقب").addStringOption(o => o.setName("name").setDescription("اللقب").setRequired(true))),
  new SlashCommandBuilder().setName("ping").setDescription("تحقق إذا Ghim🌧 شغّالة ✅"),
].map(c => c.toJSON());

function getHistory(userId) {
  if (!conversationHistory.has(userId)) conversationHistory.set(userId, []);
  return conversationHistory.get(userId);
}

function addToHistory(userId, role, content) {
  const h = getHistory(userId);
  h.push({ role, content, timestamp: Date.now() });
  if (h.length > MAX_HISTORY) h.splice(0, h.length - MAX_HISTORY);
}

export async function getAIReply(groq, userId, userContent) {
  if (!botEnabled) return "البوت متوقف حالياً. ⏸️";

  resetDailyStatsIfNeeded();

  const lastMsg = getHistory(userId).at(-1);
  if (lastMsg?.role === "user" && lastMsg?.content === userContent) {
    return "يبدو أنك أرسلت نفس الرسالة! 🌧";
  }

  addToHistory(userId, "user", userContent);
  const history = getHistory(userId);
  const hour = new Date().getHours();
  const startTime = Date.now();

  for (let i = 1; i <= 3; i++) {
    try {
      const res = await groq.chat.completions.create({
        model: AI_MODEL,
        max_completion_tokens: MAX_TOKENS,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          ...history.map(m => ({ role: m.role, content: m.content })),
        ],
      });

      const reply = res.choices[0]?.message?.content?.trim();
      const tokens = res.usage?.total_tokens ?? 0;
      const elapsed = Date.now() - startTime;

      aiStats.totalTokensToday += tokens;
      aiStats.successRequests++;
      aiStats.uniqueUsers.add(userId);
      aiStats.responseTimes.push(elapsed);
      if (aiStats.responseTimes.length > 100) aiStats.responseTimes.shift();
      aiStats.hourlyRequests[hour]++;
      aiStats.hourlyTokens[hour] += tokens;

      console.log(`[AI] tokens=${tokens} elapsed=${elapsed}ms user=${userId}`);

      if (reply) { addToHistory(userId, "assistant", reply); return reply; }
    } catch (err) {
      const status = err?.status ?? err?.response?.status;
      if (status === 429) {
        aiStats.rateLimitErrors++;
        aiStats.hourlyErrors[hour]++;
        aiStats.failedRequests++;
        console.warn(`[AI] Rate limit hit (attempt ${i})`);
        if (i === 3) return "وصلنا للحد اليومي من Groq. جربي لاحقاً! ⏳🌧";
        await new Promise(r => setTimeout(r, i * 2000));
        continue;
      }
      aiStats.failedRequests++;
      aiStats.hourlyErrors[hour]++;
      console.error(`[AI] Error attempt ${i}:`, err?.message ?? err);
      if (i === 3) {
        const fallback = "آسفة، ما قدرت أجيب رد. جربي مرة ثانية! 🌧";
        addToHistory(userId, "assistant", fallback);
        return fallback;
      }
      await new Promise(r => setTimeout(r, i * 1000));
    }
  }
}

function splitMessage(text, max = 2000) {
  if (text.length <= max) return [text];
  const chunks = [];
  let rem = text;
  while (rem.length > 0) {
    if (rem.length <= max) { chunks.push(rem); break; }
    let at = rem.lastIndexOf("\n", max);
    if (at === -1) at = max;
    chunks.push(rem.slice(0, at));
    rem = rem.slice(at).trimStart();
  }
  return chunks;
}

function formatTs(ts) {
  return new Date(ts).toLocaleString("ar-SA", { dateStyle: "short", timeStyle: "short" });
}

async function registerCommands(token, clientId) {
  const rest = new REST({ version: "10" }).setToken(token);
  await rest.put(Routes.applicationCommands(clientId), { body: [] });
  await rest.put(Routes.applicationCommands(clientId), { body: COMMANDS });
  console.log("✅ Registered", COMMANDS.length, "slash commands.");
}

const token = process.env.DISCORD_BOT_TOKEN;
const groqKey = process.env.GROQ_API_KEY;

if (!token) { console.error("❌ DISCORD_BOT_TOKEN missing"); process.exit(1); }
if (!groqKey) { console.error("❌ GROQ_API_KEY missing"); process.exit(1); }

export const groq = new Groq({ apiKey: groqKey });

export const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMembers,
  ],
});

client.once(Events.ClientReady, async (c) => {
  console.log("🌧 Ghim online as", c.user.tag);
  c.user.setActivity("معك دايماً 🌧", { type: ActivityType.Custom });
  await registerCommands(token, c.user.id);
  logOperation("Bot started");
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;
  if (!botEnabled) return;
  const isDM = !message.guild;
  const lower = message.content.toLowerCase();
  const isMentioned = message.mentions.has(client.user);
  const hasTrigger = [...botTriggers].some(t => lower.includes(t.toLowerCase()));
  if (!isDM && !isMentioned && !hasTrigger) return;

  let userContent = message.content.replace(/<@!?\d+>/g, "");
  for (const trigger of botTriggers) {
    userContent = userContent.replace(new RegExp(trigger, "gi"), "");
  }
  userContent = userContent.trim() || "أهلاً";

  try {
    await message.channel.sendTyping();
    const reply = await getAIReply(groq, message.author.id, userContent);
    for (const chunk of splitMessage(reply)) await message.reply(chunk);
  } catch (err) {
    console.error("MessageCreate error:", err);
    await message.reply("حدث خطأ، جربي مرة ثانية! 🌧").catch(() => null);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.type !== InteractionType.ApplicationCommand) return;
  if (!interaction.isChatInputCommand()) return;
  const slash = interaction;
  const userId = slash.user.id;

  if (slash.commandName === "ping") {
    await slash.reply({ content: `🌧 أنا شغّالة! Ping: ${client.ws.ping}ms | Model: ${AI_MODEL}`, ephemeral: true });
    return;
  }

  if (slash.commandName === "help") {
    const embed = new EmbedBuilder().setColor(0x5865f2).setTitle("Ghim🌧 — دليل الأوامر")
      .addFields(
        { name: "/chat رسالة", value: "كلمني وأرد عليك" },
        { name: "/private رسالة", value: "محادثة خاصة 🔒" },
        { name: "/summarize نص", value: "لخّصي أي نص 📄" },
        { name: "/remind رسالة minutes", value: "تذكير ⏰" },
        { name: "/note add/list/delete", value: "ملاحظاتك 📝" },
        { name: "/history", value: "آخر محادثاتك 💬" },
        { name: "/clear", value: "امسح المحادثة 🗑️" },
        { name: "/nickname add/list/remove", value: "ألقاب البوت 💬" },
        { name: "/ping", value: "تحقق من الاتصال ✅" },
      )
      .setFooter({ text: "أو كلمني في DM أو اذكرني في أي قناة 🌧" });
    await slash.reply({ embeds: [embed], ephemeral: true });
    return;
  }

  if (slash.commandName === "clear") {
    conversationHistory.delete(userId);
    await slash.reply({ content: "تم مسح سجل المحادثة ✨", ephemeral: true });
    return;
  }

  if (slash.commandName === "history") {
    const history = getHistory(userId);
    if (!history.length) { await slash.reply({ content: "ما عندنا محادثات بعد! 🌧", ephemeral: true }); return; }
    const lines = history.slice(-10).map(m => {
      const who = m.role === "user" ? "👤 أنت" : "🌧 Ghim";
      return `**${who}** (${formatTs(m.timestamp)})\n${m.content.slice(0, 80)}${m.content.length > 80 ? "..." : ""}`;
    });
    await slash.reply({ embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle("💬 آخر محادثاتك").setDescription(lines.join("\n\n").slice(0, 4000))], ephemeral: true });
    return;
  }

  if (slash.commandName === "chat") {
    if (!botEnabled) { await slash.reply({ content: "البوت متوقف حالياً ⏸️", ephemeral: true }); return; }
    await slash.deferReply();
    try {
      const reply = await getAIReply(groq, userId, slash.options.getString("message", true));
      const chunks = splitMessage(reply);
      await slash.editReply(chunks[0]);
      for (const c of chunks.slice(1)) await slash.followUp(c);
    } catch { await slash.editReply("حدث خطأ، جربي مرة ثانية! 🌧"); }
    return;
  }

  if (slash.commandName === "private") {
    if (!botEnabled) { await slash.reply({ content: "البوت متوقف حالياً ⏸️", ephemeral: true }); return; }
    await slash.deferReply({ ephemeral: true });
    try {
      const reply = await getAIReply(groq, userId, slash.options.getString("message", true));
      const chunks = splitMessage(reply);
      await slash.editReply(chunks[0]);
      for (const c of chunks.slice(1)) await slash.followUp({ content: c, ephemeral: true });
    } catch { await slash.editReply("حدث خطأ! 🌧"); }
    return;
  }

  if (slash.commandName === "summarize") {
    if (!botEnabled) { await slash.reply({ content: "البوت متوقف حالياً ⏸️", ephemeral: true }); return; }
    await slash.deferReply();
    try {
      const reply = await getAIReply(groq, userId, `لخّصي هذا بإيجاز: ${slash.options.getString("text", true)}`);
      const chunks = splitMessage(reply);
      await slash.editReply(chunks[0]);
      for (const c of chunks.slice(1)) await slash.followUp(c);
    } catch { await slash.editReply("حدث خطأ! 🌧"); }
    return;
  }

  if (slash.commandName === "remind") {
    const msg = slash.options.getString("message", true);
    const minutes = slash.options.getInteger("minutes", true);
    await slash.reply({ content: `⏰ سأذكّرك بـ "${msg}" بعد ${minutes} دقيقة 🌧`, ephemeral: true });
    setTimeout(async () => {
      try { await (await client.users.fetch(userId)).send(`⏰ **تذكير من Ghim🌧!**\n\n${msg} 🌧`); }
      catch { if (slash.channel) await slash.channel.send(`⏰ <@${userId}> تذكير: ${msg} 🌧`).catch(() => null); }
    }, minutes * 60 * 1000);
    return;
  }

  if (slash.commandName === "note") {
    const sub = slash.options.getSubcommand();
    if (sub === "add") {
      if (!userNotes.has(userId)) userNotes.set(userId, []);
      userNotes.get(userId).push({ text: slash.options.getString("text", true), createdAt: Date.now() });
      await slash.reply({ content: `📝 تم الحفظ! عندك ${userNotes.get(userId).length} ملاحظة 🌧`, ephemeral: true });
      return;
    }
    if (sub === "list") {
      const notes = userNotes.get(userId) ?? [];
      if (!notes.length) { await slash.reply({ content: "ما عندك ملاحظات! /note add 📝", ephemeral: true }); return; }
      await slash.reply({ embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle("📝 ملاحظاتك").setDescription(notes.map((n, i) => `**${i + 1}.** ${n.text}\n*${formatTs(n.createdAt)}*`).join("\n\n").slice(0, 4000))], ephemeral: true });
      return;
    }
    if (sub === "delete") {
      const num = slash.options.getInteger("number", true);
      const notes = userNotes.get(userId) ?? [];
      if (num < 1 || num > notes.length) { await slash.reply({ content: `رقم خاطئ. عندك ${notes.length} ملاحظة.`, ephemeral: true }); return; }
      notes.splice(num - 1, 1);
      await slash.reply({ content: `🗑️ تم حذف الملاحظة ${num} 🌧`, ephemeral: true });
      return;
    }
  }

  if (slash.commandName === "nickname") {
    const sub = slash.options.getSubcommand();
    if (sub === "add") {
      const name = slash.options.getString("name", true).toLowerCase().trim();
      if (name.length < 2) { await slash.reply({ content: "اللقب لازم حرفين على الأقل.", ephemeral: true }); return; }
      if (botTriggers.has(name)) { await slash.reply({ content: `"${name}" موجود أصلاً! 🌧`, ephemeral: true }); return; }
      botTriggers.add(name);
      await slash.reply({ content: `✅ تم إضافة "${name}" 🌧`, ephemeral: true });
      return;
    }
    if (sub === "list") {
      await slash.reply({ embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle("💬 ألقابي").setDescription([...botTriggers].map(t => `• \`${t}\``).join("\n") || "ما في ألقاب.").setFooter({ text: "كلمني بأي اسم وأرد 🌧" })], ephemeral: true });
      return;
    }
    if (sub === "remove") {
      const name = slash.options.getString("name", true).toLowerCase().trim();
      if (!botTriggers.has(name)) { await slash.reply({ content: `"${name}" مو موجود.`, ephemeral: true }); return; }
      botTriggers.delete(name);
      await slash.reply({ content: `🗑️ تم حذف "${name}" 🌧`, ephemeral: true });
      return;
    }
  }
});

client.login(token).catch(err => { console.error("❌ Login failed:", err.message); process.exit(1); });
