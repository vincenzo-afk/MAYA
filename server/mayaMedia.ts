import type { Frequency } from "../shared/mayaSettings";
import { findGif, gifPath, isGifMessage, isStickerMessage, MAYA_GIFS, MAYA_REACTIONS, MAYA_STICKERS, MEDIA_TAG as TAG } from "../shared/mayaMedia";

export { createTagFilter } from "../shared/mayaMedia";

export type MayaMediaMessage = { content: string; mediaUrl?: string };
export type MayaExtras = { text: string; media?: MayaMediaMessage; reaction?: string };

export function gifMessage(id: string): MayaMediaMessage | undefined {
  const gif = findGif(id);
  return gif && { content: `GIF: ${gif.label}`, mediaUrl: gifPath(gif.id) };
}

/** Separates what Maya says from the picture or reaction she chose. Anything outside the known set is dropped. */
export function extractMayaExtras(reply: string): MayaExtras {
  let media: MayaMediaMessage | undefined;
  let reaction: string | undefined;
  for (const [, kind, raw = ""] of Array.from(reply.matchAll(TAG))) {
    const value = raw.trim();
    if (kind.toLowerCase() === "gif") media ??= gifMessage(value.toLowerCase());
    else if (kind.toLowerCase() === "sticker") media ??= (MAYA_STICKERS as readonly string[]).includes(value) ? { content: `Sticker: ${value}` } : undefined;
    else reaction ??= (MAYA_REACTIONS as readonly string[]).find((emoji) => emoji === value || (emoji === "♥" && /^(❤️?|♥️)$/.test(value)));
  }
  return { text: reply.replace(TAG, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), media, reaction };
}

/** How a picture message reads in Maya's prompt: the same tags she writes herself. */
export function describeForPrompt(content: string) {
  if (isGifMessage(content)) return `[gif:${MAYA_GIFS.find((gif) => content === `GIF: ${gif.label}`)?.id ?? "picture"}]`;
  if (isStickerMessage(content)) return `[sticker:${content.slice("Sticker: ".length)}]`;
  return content;
}

export const isMediaMessage = (content: string) => isGifMessage(content) || isStickerMessage(content);

const LOSS = /\b(?:died|passed away|funeral|lost my (?:mom|mum|dad|father|mother|brother|sister|friend|dog|cat|job)|broke up|heartbroken)\b/i;
/** News of a loss gets a heart or nothing, whatever the model picked. */
export const isAboutLoss = (content: string) => LOSS.test(content);

/** A reaction Maya can add without being told to, for the few moments where a friend would always tap one. */
export function naturalReaction(content: string) {
  const text = content.toLowerCase().replace(/’/g, "'");
  if (isAboutLoss(text) || /\bmiss (?:him|her|them)\b/.test(text)) return "♥";
  if (/\b(?:not|never|didn't|don't|won't|can't|couldn't|wasn't|isn't|if|hope|wish)\b/.test(text)) return undefined;
  if (/\b(?:got the job|got selected|got promoted|promotion|graduated|(?:we|i) won|passed (?:my|the|all)|i did it|made it|it's my birthday|got engaged|getting married)\b/.test(text)) return "🎉";
  if (/\b(?:(?:ha){2,}h?|(?:he){2,}|lol|lmao|rofl)\b|😂|🤣/.test(text)) return "😂";
  if (/\b(?:thank you|thanks|love you|miss you|you're the best|good night)\b/.test(text)) return "♥";
  if (/\b(?:yay+|so excited|can't wait|amazing news|great news|best day)\b/.test(text)) return "🔥";
  return undefined;
}

export function mediaGuidance(sentRecently: boolean, pictures: Frequency = "sometimes", reactions: Frequency = "sometimes") {
  if (pictures === "never" && reactions === "never") return "Do not use GIF, sticker or reaction tags.";
  const reacting = reactions === "never" ? "Do not use reaction tags." : `Start your reply with [react:EMOJI] to tap a reaction onto the user's newest message, using one of: ${MAYA_REACTIONS.join(" ")}. ${reactions === "often" ? "React to most messages, choosing what truly fits." : "React the way friends do, to roughly every third message: good news, jokes, sweet or surprising things."}`;
  if (pictures === "never") return `${reacting} The app turns the tag into a reaction; the user never sees the tag text, so never mention it. Do not send GIFs or stickers unless the user asks for one. Never react playfully to something serious.`;
  return `You can send animated GIFs and stickers, and react to the user's message, by writing a tag. The app turns tags into pictures; the user never sees the tag text.
${reacting}
[gif:ID] with one ID from: ${MAYA_GIFS.map((gif) => `${gif.id} (${gif.label})`).join(", ")}.
[sticker:EMOJI] with one of: ${MAYA_STICKERS.join(" ")}.
Messages in the conversation that look like these tags are pictures that were sent; respond to their mood. ${sentRecently
    ? "You sent a picture very recently, so do not send another unless the user asks for one or has just sent one."
    : pictures === "often" ? "The user enjoys pictures, so add one to about half of your replies when it fits." : "Use a picture the way a friend does: when it adds warmth or a laugh, for celebrations, greetings and jokes, not in most replies."} When the user asks for a GIF or sticker, always include one. Send at most one GIF or sticker, at the end, after your words. Never describe the picture or mention tags. Never use pictures when the user is in distress or the topic is serious.`;
}
