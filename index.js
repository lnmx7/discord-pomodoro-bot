require('dotenv').config();
const { Client, Events, GatewayIntentBits, MessageFlags, REST, Routes, SlashCommandBuilder } = require('discord.js');

const MINUTE_MS = 60_000;
const EPHEMERAL = { flags: MessageFlags.Ephemeral };
const sessions = new Map();

const commands = [
  new SlashCommandBuilder()
    .setName('pomodoro')
    .setDescription('بدء جلسة تركيز تتبعها استراحة')
    .addIntegerOption((o) => o.setName('focus').setDescription('دقائق التركيز (1 إلى 120)').setMinValue(1).setMaxValue(120))
    .addIntegerOption((o) => o.setName('break').setDescription('دقائق الاستراحة (1 إلى 30)').setMinValue(1).setMaxValue(30)),
  new SlashCommandBuilder()
    .setName('pomodoro-stop')
    .setDescription('إيقاف جلستك الحالية'),
].map((c) => c.toJSON());

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, async (c) => {
  console.log(`Logged in as ${c.user.tag}`);
  const rest = new REST().setToken(process.env.DISCORD_TOKEN);
  const route = process.env.GUILD_ID
    ? Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID)
    : Routes.applicationCommands(process.env.CLIENT_ID);
  await rest.put(route, { body: commands });
  console.log('Slash commands registered');
});

function startSession(i) {
  if (sessions.has(i.user.id)) {
    return i.reply({ content: 'عندك جلسة شغالة، أوقفها بـ /pomodoro-stop أول.', ...EPHEMERAL });
  }
  const focus = i.options.getInteger('focus') ?? 25;
  const rest = i.options.getInteger('break') ?? 5;
  const channel = i.channel;
  const session = { timeouts: [] };
  sessions.set(i.user.id, session);

  const later = (ms, fn) => session.timeouts.push(setTimeout(fn, ms));
  const notify = (text) => channel.send({ content: `${i.user} ${text}`, allowedMentions: { users: [i.user.id] } })
    .catch((err) => console.error('Pomodoro notify failed:', err.message));

  later(focus * MINUTE_MS, async () => {
    await notify(`انتهى وقت التركيز (${focus} دقيقة)، خذ استراحة ${rest} دقيقة.`);
    later(rest * MINUTE_MS, () => {
      sessions.delete(i.user.id);
      notify('انتهت الاستراحة، جاهز للجلسة الجاية؟');
    });
  });

  return i.reply({ content: `بدأت جلسة تركيز ${focus} دقيقة ثم استراحة ${rest} دقيقة.`, ...EPHEMERAL });
}

function stopSession(i) {
  const session = sessions.get(i.user.id);
  if (!session) return i.reply({ content: 'ما عندك جلسة شغالة.', ...EPHEMERAL });
  session.timeouts.forEach(clearTimeout);
  sessions.delete(i.user.id);
  return i.reply({ content: 'تم إيقاف الجلسة.', ...EPHEMERAL });
}

client.on(Events.InteractionCreate, async (i) => {
  if (!i.isChatInputCommand() || !i.guildId) return;
  try {
    if (i.commandName === 'pomodoro') return await startSession(i);
    if (i.commandName === 'pomodoro-stop') return await stopSession(i);
  } catch (err) {
    console.error(err);
  }
});

if (!process.env.DISCORD_TOKEN) throw new Error('ضع DISCORD_TOKEN في ملف .env');
client.login(process.env.DISCORD_TOKEN);
