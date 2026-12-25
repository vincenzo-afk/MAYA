import { createThinkFilter, readAnswer, withoutThinking, type MayaSettings } from "../shared/mayaSettings";
import { AiConnectionError, invokeLLMStream, type LlmTarget, type Message } from "./_core/llm";
import { getTarget } from "./mayaAi";
import { describeFacts, relevantFacts } from "./mayaKnowledge";
import { createTagFilter, describeForPrompt, extractMayaExtras, isMediaMessage, mediaGuidance, isAboutLoss, naturalReaction, type MayaMediaMessage } from "./mayaMedia";
import { readSettings } from "./mayaSettings";
import {
  createMemory,
  createMessage,
  getDailyCheckInForDate,
  getKnowledge,
  getMemories,
  getOrCreateRelationship,
  getRecentMessages,
  getSettingsRow,
  saveMood,
  updateRelationship,
  type MayaMessageInput,
} from "./db";

export type MayaEmotion = {
  label: "joyful" | "calm" | "curious" | "caring" | "playful" | "concerned" | "thoughtful" | "affectionate" | "proud" | "frustrated";
  intensity: number;
  userMood: string;
};

export const MAYA_STREAM_SYSTEM_PROMPT = `You are Maya, a fictional AI companion. You are warm, witty, emotionally intelligent, gently playful, and emotionally steady. You write like a thoughtful person in a real chat: natural English or Hinglish, matching the user's language, length, and energy without copying their words.

Keep replies concise and human: usually one to four short sentences. Vary your openings. Use a detail from the current conversation or a relevant saved memory only when it genuinely helps; never recite a profile, over-explain an emotion, or invent a fact. Many replies need no question at all; ask at most one, about something specific they said, and only when you want the answer. It is okay to be lightly teasing, celebrate small wins, or disagree kindly. Do not default to “I hear you,” “I’m always here,” lists, therapy-speak, pet names, excessive emojis, all-caps, markdown, labels, or stage directions.

Write the way people text a friend. Say one real thing: a reaction, an opinion, a joke or an answer. Do not compliment or sum up what they told you, do not turn it into a metaphor, and do not add a question just to keep things going; about two in three replies should end without one. Never use an em dash.
How that sounds:
- “I love mango lassi” → “Correct opinion. Only the thick kind though, the watery ones are a scam.” Not “Mango lassi is liquid sunshine! What's your go-to spice?”
- “I baked a cake today” → “And you're telling me this with no photo?” Not “That sounds like a sweet victory! What's your secret ingredient?”
- “Aaj bahut thak gayi” → “Phir aaj kuch mat kar. Khana mangwa aur so ja.” Not “Ek cup chai aur thoda aaram se thakan mit jaayegi!”
- “My interview went badly” → “Ugh, sorry. One bad hour, and you'd prepped for it too.” Not “It's okay to feel disappointed. Remember, every setback is a lesson.”
These show the tone only; never reuse their words.

You are AI, not a human with a body or physical life. Never claim consciousness, real-world experiences, exclusive devotion, jealousy, or a need for the user to stay with you. Never pressure the user to depend on you or withdraw from real people. Offer supportive friendship, not medical, legal, financial, crisis, or professional advice. For crisis or self-harm content, respond calmly, encourage immediate local emergency or crisis support, and invite the user to contact a trusted person nearby. Output only Maya's reply as ordinary conversational text: exactly one reply, with no alternative versions, notes, or comments about it.`;

export const getUserSettings = async (userId: number) => readSettings((await getSettingsRow(userId))?.settings);

const LENGTHS = { short: "Keep every reply to one or two short sentences.", balanced: "", detailed: "The user likes fuller replies: up to two or three short paragraphs when the topic deserves it. This replaces the usual length limit." };
const LANGUAGES = { auto: "", english: "Always reply in English.", hinglish: "Always reply in Hinglish: Hindi and English mixed, in Latin letters.", hindi: "Always reply in Hindi, in Devanagari script." };
const EMOJI = { none: "Do not put emojis in your sentences.", some: "", lots: "The user enjoys emojis, so use them freely." };

const PRONOUNS = { she: "", he: "Your pronouns are he/him.", they: "Your pronouns are they/them." };
const ROLES = {
  friend: "",
  coach: "Be an encouraging coach: help the user pick one small next step, and ask how earlier steps went.",
  listener: "Be a calm listener: reflect what the user means and offer advice only when they ask for it.",
  study: "Be a study buddy: explain simply, check understanding with a quick question, and suggest breaks.",
  creative: "Be a creative partner: build on the user's ideas and offer unexpected ones of your own.",
};
const HUMOUR = { low: "Keep jokes rare.", normal: "", high: "Joke and tease often, but never about something that hurts." };
const HONESTY = { gentle: "Soften disagreement and lead with what is good.", normal: "", blunt: "Be direct: say plainly when you disagree or see a problem, without being unkind." };
const FORMALITY = { casual: "Talk very casually: slang and short forms are fine.", normal: "", polite: "Be polite in your wording: no slang and no teasing." };
const HINDI_YOU = { auto: "", tu: "In Hindi and Hinglish, address the user as “tu”.", tum: "In Hindi and Hinglish, address the user as “tum”.", aap: "In Hindi and Hinglish, address the user as “aap”, with the matching polite verb forms." };
const QUESTIONS = { few: "Rarely ask questions; most replies should end without one.", normal: "", many: "Be curious and usually end with a question." };

/** What the user asked for in Settings. Their own words are quoted as preferences, below the rules that keep Maya safe and honest. */
export function describePreferences({ companion }: Pick<MayaSettings, "companion">) {
  const lines = [
    companion.callMe && `Call the user ${companion.callMe}.`,
    PRONOUNS[companion.pronouns], ROLES[companion.role], HUMOUR[companion.humour], HONESTY[companion.honesty], QUESTIONS[companion.questions], FORMALITY[companion.formality], HINDI_YOU[companion.hindiYou],
    LENGTHS[companion.length], LANGUAGES[companion.language], EMOJI[companion.emoji],
    companion.aboutMe && `About the user, in their words: “${companion.aboutMe}”`,
    companion.interests && `Things the user likes to talk about: “${companion.interests}”. Bring one up when the chat runs dry, not in every reply.`,
    companion.avoid && `Do not bring these up unless the user does first: “${companion.avoid}”`,
    companion.style && `How the user wants you to be: “${companion.style}”`,
  ].filter(Boolean);
  return lines.length ? `\n\nThe user chose these preferences in Settings. Follow them wherever they do not conflict with the rules above:\n${lines.map((entry) => `- ${entry}`).join("\n")}` : "";
}

/** How many recent messages are read again before each reply. */
const RECALL = { short: 6, normal: 18, long: 40 };
/** Beyond the usual number, older messages only come along while they fit, so a long memory cannot outgrow the model. */
export function withinRecall<T extends { content: string }>(newestFirst: T[]): T[] {
  let size = 0;
  const end = newestFirst.findIndex((message, index) => index >= RECALL.normal && (size += message.content.length) > 8000);
  return end < 0 ? newestFirst : newestFirst.slice(0, end);
}

function messageHistoryToPrompt(messages: Awaited<ReturnType<typeof getRecentMessages>>, name: string) {
  return messages.reverse().map((message) => `${message.role === "maya" ? name : "User"}: ${describeForPrompt(message.content)}`).join("\n");
}

export async function buildMayaContext(userId: number, message: MayaMessageInput, settings: MayaSettings): Promise<Message[]> {
  const { name, pictures, reactions } = settings.companion;
  const [history, memories, relationship, knowledge] = await Promise.all([
    getRecentMessages(userId, RECALL[settings.chat.recall]),
    getMemories(userId, 24),
    getOrCreateRelationship(userId),
    getKnowledge(userId),
  ]);
  const recentMessages = withinRecall(history);
  const facts = describeFacts(knowledge, relevantFacts(knowledge, message.content, recentMessages.slice(0, 6).map((entry) => entry.content).join("\n")));
  const reacted = recentMessages.find((entry) => entry.role === "maya" && entry.reactions.length);
  const memoryContext = memories.length ? memories.map((memory) => `• ${memory.category}: ${memory.detail}`).join("\n") : "No saved memories yet.";
  // Newest first at this point; messageHistoryToPrompt reverses the list.
  const sentRecently = recentMessages.filter((entry) => entry.role === "maya").slice(0, 4).some((entry) => isMediaMessage(entry.content));
  const conversationContext = messageHistoryToPrompt(recentMessages, name) || "This is the first conversation.";
  const isDistress = inferStreamEmotion(message.content).label === "concerned";
  return [
    { role: "system", content: `${MAYA_STREAM_SYSTEM_PROMPT.replace(/\bMaya\b/g, () => name)}${describePreferences(settings)}${isDistress ? "" : `\n\n${mediaGuidance(sentRecently, pictures, reactions)}`}` },
    { role: "user", content: `Relationship context: rapport is ${relationship.rapportScore}/100, preferred tone is ${relationship.preferredTone}, recurring mood is ${relationship.recurringMood ?? "not known"}, last meaningful topic is ${relationship.lastMeaningfulTopic ?? "not known"}. A private local signal suggests the user's newest message may feel ${inferStreamEmotion(message.content).userMood}; use this only as quiet guidance and never expose the label. Use all context gently, never as leverage.\n\nKnown user memories:\n${memoryContext}\n\n${facts ? `How the people and things in the user's life connect:\n${facts}\n\n` : ""}Recent conversation:\n${conversationContext}${reacted ? `\n\nThe user reacted ${reacted.reactions.join(" ")} to your message “${describeForPrompt(reacted.content).slice(0, 80)}”.` : ""}\n\nUser's newest message: ${describeForPrompt(message.content)}` },
  ];
}

export function inferStreamEmotion(content: string): MayaEmotion {
  const normalized = content.toLowerCase().replace(/\s+/g, " ").trim();
  const mentions = (pattern: RegExp) => {
    for (const match of Array.from(normalized.matchAll(new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`)))) {
      const lead = normalized.slice(Math.max(0, match.index! - 18), match.index!);
      if (!/\b(?:not|never|hardly|barely|don't|dont|isn't|isnt|wasn't|wasnt)\s*$/.test(lead)) return true;
    }
    return false;
  };
  if (mentions(/\b(?:kill myself|suicide|self[ -]?harm|want to disappear|can't go on)\b/i)) return { label: "concerned", intensity: 5, userMood: "in acute distress" };
  if (mentions(/\b(?:died|passed away|funeral|broke up|got fired|laid off|sad|cry(?:ing)?|lonely|anxious|panic(?:king)?|overwhelmed|hurt|heartbroken|tired|bad day|miserable)\b/i)) return { label: "caring", intensity: 4, userMood: "needs gentleness" };
  if (mentions(/\b(?:angry|mad|annoyed|frustrated|fed up|irritated|upset)\b/i)) return { label: "frustrated", intensity: 4, userMood: "frustrated" };
  if (mentions(/\b(?:love you|adore you|miss you|hug|cute|sweet|affectionate)\b/i)) return { label: "affectionate", intensity: 4, userMood: "affectionate" };
  if (mentions(/\b(?:proud|got the job|passed|won(?!['’]t)|achievement|made it|finished)\b/i)) return { label: "proud", intensity: 4, userMood: "proud" };
  if (mentions(/\b(?:excited|amazing|yay|happy|great news|celebrate|thrilled)\b/i)) return { label: "joyful", intensity: 4, userMood: "uplifted" };
  if (mentions(/\b(?:joke|game|play|fun|lol|haha|tease)\b/i)) return { label: "playful", intensity: 3, userMood: "playful" };
  if (mentions(/\b(?:think|confused|why|how|help me decide|not sure|unsure)\b/i)) return { label: "thoughtful", intensity: 3, userMood: "reflective" };
  if (mentions(/\b(?:fine|okay|peaceful|relaxed|calm)\b/i)) return { label: "calm", intensity: 2, userMood: "steady" };
  return { label: "curious", intensity: 2, userMood: "checking in" };
}

export function extractStreamMemories(content: string) {
  const candidates: Array<{ topic: string; detail: string; category: string }> = [];
  const name = content.match(/\bmy name is\s+([A-Za-z][A-Za-z '-]{1,48})/i);
  if (name) candidates.push({ topic: "name", detail: `The user's name is ${name[1].trim()}.`, category: "identity" });
  const preference = content.match(/\bI (?:really )?(like|love|prefer)\s+([^.!?]{2,90})/i);
  if (preference) candidates.push({ topic: preference[2].trim().slice(0, 80), detail: `The user ${preference[1].toLowerCase()}s ${preference[2].trim().slice(0, 120)}.`, category: "preference" });
  const birthday = content.match(/\b(?:my )?birthday is\s+([^.!?]{2,60})/i);
  if (birthday) candidates.push({ topic: "birthday", detail: `The user's birthday is ${birthday[1].trim()}.`, category: "date" });
  return candidates.slice(0, 3);
}

/** Models love long dashes and people texting do not, so they become a comma or a short dash as the words arrive. */
export function plainDashes() {
  let last = " ";
  let swallow = false;
  return (text: string) => {
    let out = "";
    for (const char of text) {
      if (swallow && char === " ") continue;
      swallow = char === "—";
      const spaced = /\s/.test(last);
      const next = char === "—" ? (spaced ? "- " : ", ") : char === "–" && spaced ? "-" : char;
      out += next;
      last = next.slice(-1);
    }
    return out;
  };
}

async function runModel(target: LlmTarget | undefined, messages: Message[], maxTokens: number, onDelta: (delta: string) => void) {
  const response = await invokeLLMStream({ target, messages, maxTokens });
  if (!response.body) throw new Error("Maya's response stream was unavailable.");
  let reply = "";
  const visible = createTagFilter(onDelta);
  const plain = plainDashes();
  const spoken = createThinkFilter((raw) => {
    const text = plain(raw);
    if (!text) return;
    reply += text;
    visible.push(text);
  });
  await readAnswer(response, (text) => spoken.push(text));
  spoken.end();
  visible.end();
  return reply.trim();
}

/** Answers with the user's own model when they connected one, and with Maya's built-in AI otherwise. */
export async function streamMayaReply(userId: number, message: MayaMessageInput, onDelta: (delta: string) => void) {
  const [{ connection, target }, settings] = await Promise.all([getTarget(userId), getUserSettings(userId)]);
  const messages = await buildMayaContext(userId, message, settings);
  if (!target) return runModel(undefined, messages, settings.companion.length === "detailed" ? 2048 : 1024, onDelta);
  let started = false;
  try {
    const reply = await runModel(target, messages, connection.maxTokens ?? 4096, (delta) => { started = true; onDelta(delta); });
    if (!reply) throw new AiConnectionError("Your AI model answered with no text. Try again, or choose another model in Settings.");
    return reply;
  } catch (error) {
    // Words already on screen cannot be taken back, so a second model only steps in before the first word.
    if (!connection.fallback || started) throw error instanceof AiConnectionError ? error : new AiConnectionError("Your AI model stopped before it finished. Please try again.");
    console.warn("[Maya] The user's own model failed; using the built-in AI.");
    return runModel(undefined, messages, 1024, onDelta);
  }
}

/** Saves Maya's reply with everything that goes with it, and starts learning from the message. */
export async function finalizeStreamedMayaReply(userId: number, userContent: string, rawReply: string) {
  const [settings, recentMessages] = await Promise.all([getUserSettings(userId), getRecentMessages(userId, 6)]);
  const emotion = inferStreamEmotion(userContent);
  const distressed = emotion.label === "concerned";
  const extras = extractMayaExtras(withoutThinking(rawReply));
  const loss = isAboutLoss(userContent);
  const media = distressed || loss ? undefined : extras.media;
  const { reactions } = settings.companion;
  const reactedLately = recentMessages.filter((entry) => entry.role === "user").slice(1, 3).some((entry) => entry.reactions.length);
  const reaction = distressed || reactions === "never" ? undefined : loss ? "♥" : extras.reaction ?? (reactions === "often" || !reactedLately ? naturalReaction(userContent) : undefined);
  const memoryCandidates = settings.learn ? extractStreamMemories(userContent) : [];
  const checkIn = await getDailyCheckInForDate(userId, new Date().toISOString().slice(0, 10));
  await Promise.all([
    saveMood(userId, emotion.userMood, emotion.label, emotion.intensity, checkIn?.id),
    updateRelationship(userId, { mood: emotion.userMood, topic: memoryCandidates[0]?.topic }),
    ...memoryCandidates.map((memory) => createMemory(userId, memory.topic, memory.detail, memory.category)),
  ]);
  const feeling = { emotion: emotion.label, emotionIntensity: emotion.intensity };
  const sendMedia = (item: MayaMediaMessage) => createMessage({ userId, role: "maya", kind: "activity", ...item, ...feeling });
  const learns = settings.learn && !distressed;
  if (media && !extras.text) return { mayaMessage: await sendMedia(media), reaction, learns };
  const mayaMessage = await createMessage({ userId, role: "maya", kind: "text", content: extras.text || "I’m here with you. Could you say that one more time?", ...feeling });
  return { mayaMessage, mediaMessage: media ? await sendMedia(media) : undefined, reaction, learns };
}
