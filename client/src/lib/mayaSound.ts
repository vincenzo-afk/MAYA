let context: AudioContext | undefined;

/** Two soft notes. Made here, so there is no sound file to load. */
export function playReplySound() {
  try {
    context ??= new AudioContext();
    void context.resume();
    const start = context.currentTime + .02;
    [523.25, 783.99].forEach((pitch, index) => {
      const [note, volume] = [context!.createOscillator(), context!.createGain()];
      const at = start + index * .11;
      note.frequency.value = pitch;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(.08, at + .015);
      volume.gain.exponentialRampToValueAtTime(.0001, at + .32);
      note.connect(volume).connect(context!.destination);
      note.start(at); note.stop(at + .34);
    });
  } catch { /* this browser has no sound */ }
}
