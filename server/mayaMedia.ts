import { findGif, gifPath, isGifMessage, isStickerMessage, MAYA_GIFS, MAYA_REACTIONS, MAYA_STICKERS } from "../shared/mayaMedia";

const TAG = /\[(gif|sticker|react)(?::\s*([^\]\n]{1,24}))?\]/gi;
const LONGEST_TAG = 36;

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

/** Passes streamed text on while holding back tags, which can arrive split across several pieces. */
export function createTagFilter(onText: (text: string) => void) {
  let held = "";
  const release = (text: string) => { if (text) onText(text); };
  return {
    push(delta: string) {
      held = (held + delta).replace(TAG, "");
      const open = held.lastIndexOf("[");
      const mayBeTag = open >= 0 && held.length - open <= LONGEST_TAG && !held.slice(open).includes("]");
      const cut = mayBeTag ? open : held.length;
      release(held.slice(0, cut));
      held = held.slice(cut);
    },
    end() { release(held.replace(TAG, "")); held = ""; },
  };
}

/** How a picture message reads in Maya's prompt: the same tags she writes herself. */
export function describeForPrompt(content: string) {
  if (isGifMessage(content)) return `[gif:${MAYA_GIFS.find((gif) => content === `GIF: ${gif.label}`)?.id ?? "picture"}]`;
  if (isStickerMessage(content)) return `[sticker:${content.slice("Sticker: ".length)}]`;
  return content;
}

export const isMediaMessage = (content: string) => isGifMessage(content) || isStickerMessage(content);

export function mediaGuidance(sentRecently: boolean) {
  return `You can send animated GIFs and stickers, and react to the user's message, by writing a tag. The app turns tags into pictures; the user never sees the tag text.
[gif:ID] with one ID from: ${MAYA_GIFS.map((gif) => `${gif.id} (${gif.label})`).join(", ")}.
[sticker:EMOJI] with one of: ${MAYA_STICKERS.join(" ")}.
[react:EMOJI] with one of: ${MAYA_REACTIONS.join(" ")}.
Messages in the conversation that look like these tags are pictures that were sent; respond to their mood. ${sentRecently
    ? "You sent a picture very recently, so do not send another unless the user asks for one or has just sent one."
    : "Use a picture the way a friend does: when it adds warmth or a laugh, for celebrations, greetings and jokes, not in most replies."} When the user asks for a GIF or sticker, always include one. Send at most one GIF or sticker, at the end, after your words. Never describe the picture or mention tags. Never use them when the user is in distress or the topic is serious.`;
}
