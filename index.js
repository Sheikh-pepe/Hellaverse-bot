require("dotenv").config();

const express = require("express");
const fs = require("fs");
const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
} = require("discord.js");
const Groq = require("groq-sdk");

// 🌐 KEEP ALIVE
const app = express();

app.get("/", (req, res) => {
  res.status(200).send("✅ Bot is alive and running");
});

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`🌐 Web server running on port ${PORT}`);
});

server.on("error", (err) => {
  console.error("SERVER ERROR:", err);
});

// 📚 LOAD CHARACTERS
const characters = JSON.parse(fs.readFileSync("./characters.json", "utf8"));

// 🤖 DISCORD CLIENT
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

const groq = new Groq({ apiKey: process.env.GROQ_KEY });

// 🧠 MEMORY SYSTEM
const lastScenes = new Map();

// ⏱ delay
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* =========================
   SLASH COMMANDS
========================= */

const commands = [
  new SlashCommandBuilder()
    .setName("rp")
    .setDescription("Start a roleplay scene")
    .addStringOption(opt =>
      opt.setName("characters")
        .setDescription("Example: alastor,angel,vox")
        .setRequired(true)
    )
    .addStringOption(opt =>
      opt.setName("scene")
        .setDescription("What is happening?")
        .setRequired(true)
    )
    .addBooleanOption(opt =>
      opt.setName("episode")
        .setDescription("Long story mode")
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName("continue")
    .setDescription("Continue last RP scene"),

  new SlashCommandBuilder()
    .setName("chars")
    .setDescription("Show all characters"),

  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Show help menu"),
].map(cmd => cmd.toJSON());

const rest = new REST({ version: "10" }).setToken(process.env.TOKEN);

client.once("ready", async () => {
  console.log(`Logged in as ${client.user.tag}`);

  try {
    await rest.put(
      Routes.applicationCommands(client.user.id),
      { body: commands }
    );
    console.log("⚡ Slash commands loaded");
  } catch (err) {
    console.error(err);
  }
});

/* =========================
   MESSAGE COMMANDS
========================= */

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  const msg = message.content.toLowerCase();

  if (msg === "ping") return message.reply("pong 🏓");

  if (msg === "!help") {
    return message.reply(
`📖 RP GUIDE

!rp char1 char2 scene
!rp ep char1 char2 long story
!continue → continue last scene`
    );
  }

  if (msg === "!chars") {
    return message.reply(
      "🎭 Characters:\n" + Object.keys(characters).join(", ")
    );
  }

  if (msg === "!continue") {
    const memory = lastScenes.get(message.channel.id);

    if (!memory) {
      return message.reply("❌ No previous scene found");
    }

    return runRP(
      message.channel,
      memory.charData,
      "Continue the previous scene naturally",
      false,
      memory.isEpisode,
      true
    );
  }

  if (msg.startsWith("!rp")) {
    const parts = msg.split(" ");

    let index = 1;
    let isEpisode = false;

    if (parts[1] === "ep") {
      isEpisode = true;
      index++;
    }

    const chars = parts.slice(index, index + 5).map(c => c.toLowerCase());
    const topic = parts.slice(index + 5).join(" ");

    const charData = chars.map(c => characters[c]).filter(Boolean);

    if (charData.length < 2) {
      return message.reply("❌ Need at least 2 valid characters");
    }

    if (!topic || topic.length < 2) {
      return message.reply("❌ Give a proper scene");
    }

    await message.reply(`🎬 RP starting with: ${chars.join(", ")}`);

    runRP(message.channel, charData, topic, false, isEpisode);
  }
});

/* =========================
   SLASH COMMANDS HANDLER
========================= */

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const name = interaction.commandName;

  if (name === "help") {
    return interaction.reply(
`🎮 RP ENGINE

/rp characters:<names> scene:<scene> episode:true/false
/continue → continue last scene
/chars → list characters`
    );
  }

  if (name === "chars") {
    return interaction.reply(
      "🎭 Characters:\n" + Object.keys(characters).join(", ")
    );
  }

  if (name === "continue") {
    const memory = lastScenes.get(interaction.channelId);

    if (!memory) {
      return interaction.reply("❌ No previous scene found");
    }

    await interaction.deferReply();

    return runRP(
      interaction,
      memory.charData,
      "Continue the previous scene naturally",
      true,
      memory.isEpisode,
      true
    );
  }

  if (name === "rp") {
    const charsRaw = interaction.options.getString("characters");
    const scene = interaction.options.getString("scene");
    const isEpisode = interaction.options.getBoolean("episode") || false;

    const chars = charsRaw.split(",").map(c => c.trim().toLowerCase());
    const charData = chars.map(c => characters[c]).filter(Boolean);

    if (charData.length < 2) {
      return interaction.reply("❌ Need at least 2 valid characters");
    }

    await interaction.deferReply();

    await interaction.editReply(
      `🎬 RP starting with: ${chars.join(", ")} ${isEpisode ? "(EPISODE MODE)" : ""}`
    );

    runRP(interaction, charData, scene, true, isEpisode);
  }
});

/* =========================
   CORE ENGINE
========================= */

async function runRP(target, charData, topic, isSlash = false, isEpisode = false, isContinuation = false) {
  const prompt = `
You are a HIGH-ACCURACY HELLAVERSE ROLEPLAY ENGINE.

STRICT RULES:
- NEVER break character
- NEVER change personality
- NEVER exaggerate emotions unnaturally
- ALWAYS follow speech style
- ALWAYS respect relationships

CRITICAL CHARACTER LOCK:
- Alastor NEVER shouts or loses control
- Calm characters stay calm
- Emotional characters escalate naturally only

OUTPUT:
${isEpisode ? "12–20 sentences, evolving story" : "6–12 sentences"}

MODE:
${isEpisode ? "EPISODE" : "SCENE"}

${isContinuation ? "CONTINUE FROM LAST SCENE NATURALLY" : ""}

CHARACTERS:
${JSON.stringify(charData, null, 2)}

SCENE:
${topic}
`;

  try {
    const res = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      temperature: 1.1,
      messages: [{ role: "user", content: prompt }],
    });

    const text = res.choices[0].message.content;
    const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);

    for (const s of sentences) {
      if (isSlash) {
        await target.followUp({ content: s });
      } else {
        await target.send(s);
      }
      await sleep(1200);
    }

    // 🧠 SAVE MEMORY
    lastScenes.set(
      target.channelId || target.channel?.id,
      { charData, topic, isEpisode }
    );

  } catch (err) {
    console.error(err);
  }
}

client.login(process.env.TOKEN);