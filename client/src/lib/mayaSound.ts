import type { ReplyTone, Volume } from "@shared/mayaSettings";

let context: AudioContext | undefined;
type Note = { pitch: number; at: number; long: number; slide?: number; wave?: OscillatorType };
const TONES: Record<ReplyTone, Note[]> = {
  chime: [{ pitch: 523.25, at: 0, long: .32 }, { pitch: 783.99, at: .11, long: .32 }],
  drop: [{ pitch: 420, at: 0, long: .16, slide: 980 }],
  knock: [{ pitch: 190, at: 0, long: .09, slide: 110, wave: "triangle" }, { pitch: 190, at: .14, long: .09, slide: 110, wave: "triangle" }],
};
const LOUDNESS: Record<Volume, number> = { quiet: .035, normal: .08, loud: .2 };

/** Every sound is made here, so there are no sound files to load. */
function play(notes: Note[], volume: Volume) {
  try {
    context ??= new AudioContext();
    void context.resume();
    const start = context.currentTime + .02;
    for (const { pitch, at, long, slide, wave = "sine" } of notes) {
      const [note, gain] = [context.createOscillator(), context.createGain()];
      const from = start + at;
      note.type = wave;
      note.frequency.setValueAtTime(pitch, from);
      if (slide) note.frequency.exponentialRampToValueAtTime(slide, from + long);
      gain.gain.setValueAtTime(0, from);
      gain.gain.linearRampToValueAtTime(LOUDNESS[volume], from + .015);
      gain.gain.exponentialRampToValueAtTime(.0001, from + long);
      note.connect(gain).connect(context.destination);
      note.start(from); note.stop(from + long + .02);
    }
  } catch { /* this browser has no sound */ }
}

export const playReplySound = (tone: ReplyTone = "chime", volume: Volume = "normal") => play(TONES[tone], volume);
/** Goes up when the user won, and gently down when Maya did. */
export const playWinSound = (userWon: boolean, volume: Volume = "normal") => play((userWon ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 587.33, 523.25]).map((pitch, index) => ({ pitch, at: index * .12, long: .4 })), volume);
