/** Animated reactions served from client/public/gifs, shared by the picker and by Maya herself. */
export const MAYA_GIFS = [
  { id: "hug", label: "Big hug" }, { id: "laugh", label: "Laughing" }, { id: "love", label: "Feeling loved" }, { id: "party", label: "Party time" },
  { id: "wow", label: "Starstruck" }, { id: "please", label: "Puppy eyes" }, { id: "crying", label: "Crying" }, { id: "oops", label: "Nervous laugh" },
  { id: "thinking", label: "Thinking" }, { id: "eyeroll", label: "Eye roll" }, { id: "sleepy", label: "Sleepy" }, { id: "mindblown", label: "Mind blown" },
  { id: "cool", label: "Cool" }, { id: "hello", label: "Hello" }, { id: "clap", label: "Clapping" }, { id: "thumbsup", label: "Thumbs up" },
  { id: "strong", label: "You’ve got this" }, { id: "dance", label: "Dancing" }, { id: "confetti", label: "Confetti" }, { id: "cake", label: "Cake" },
  { id: "chai", label: "Chai break" }, { id: "fire", label: "On fire" }, { id: "heart", label: "Heart" }, { id: "cat", label: "Smitten cat" },
] as const;
export type MayaGif = (typeof MAYA_GIFS)[number];

export const MAYA_STICKERS = ["🌷", "🤗", "☕", "🎉", "🌙", "🐣", "💌", "🎧", "🍕", "🧸", "🌸", "🏆"] as const;
export const MAYA_REACTIONS = ["♥", "😊", "😂", "🎉", "👏", "🔥", "😮", "🥺", "👍", "✨"] as const;

export const gifPath = (id: string) => `/gifs/${id}.webp`;
export const findGif = (id: string) => MAYA_GIFS.find((gif) => gif.id === id);
export const isGifMessage = (content: string) => content === "GIF" || content.startsWith("GIF: ");
export const isStickerMessage = (content: string) => content.startsWith("Sticker: ");

export const MEDIA_TAG = /\[(gif|sticker|react)(?::\s*([^\]\n]{1,24}))?\]/gi;
const LONGEST_TAG = 36;

/** Passes streamed text on while holding back tags, which can arrive split across several pieces. */
export function createTagFilter(onText: (text: string) => void) {
  let held = "";
  const release = (text: string) => { if (text) onText(text); };
  return {
    push(delta: string) {
      held = (held + delta).replace(MEDIA_TAG, "");
      const open = held.lastIndexOf("[");
      const mayBeTag = open >= 0 && held.length - open <= LONGEST_TAG && !held.slice(open).includes("]");
      const cut = mayBeTag ? open : held.length;
      release(held.slice(0, cut));
      held = held.slice(cut);
    },
    end() { release(held.replace(MEDIA_TAG, "")); held = ""; },
  };
}
