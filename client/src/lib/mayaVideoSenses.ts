import { preferredAudioMimeType } from "./mayaChatUtils";

const FRAME_WIDTH = 768;
const CLIP_MS = 20_000;

export function toDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Still image of what a video shows now. `crop` is in fractions of the frame. */
export function captureFrame(video: HTMLVideoElement, crop = { x: 0, y: 0, width: 1, height: 1 }) {
  const x = Math.max(0, crop.x);
  const y = Math.max(0, crop.y);
  const width = Math.min(1, crop.x + crop.width) - x;
  const height = Math.min(1, crop.y + crop.height) - y;
  if (!video.videoWidth || width <= 0.02 || height <= 0.02) return undefined;
  const sourceWidth = video.videoWidth * width;
  const sourceHeight = video.videoHeight * height;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(Math.min(FRAME_WIDTH, sourceWidth));
  canvas.height = Math.round((canvas.width * sourceHeight) / sourceWidth);
  canvas.getContext("2d")!.drawImage(video, video.videoWidth * x, video.videoHeight * y, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", .72);
}

export type ClipRecorder = { start: () => void; take: () => Promise<Blob | null> };

/** Records sound in short, separately playable clips. `take` ends the current clip early. */
export function createClipRecorder(stream: MediaStream, onClip: (clip: Blob) => void): ClipRecorder | null {
  const tracks = stream.getAudioTracks();
  if (!tracks.length || typeof MediaRecorder === "undefined") return null;
  const mimeType = preferredAudioMimeType((type) => MediaRecorder.isTypeSupported(type));
  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let startedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const take = () => new Promise<Blob | null>((resolve) => {
    clearTimeout(timer);
    const current = recorder;
    recorder = null;
    if (!current || current.state === "inactive") { resolve(null); return; }
    const parts = chunks;
    const longEnough = Date.now() - startedAt > 1500;
    current.onstop = () => resolve(longEnough && parts.length ? new Blob(parts, { type: current.mimeType || "audio/webm" }) : null);
    current.stop();
  });
  const start = () => {
    if (recorder || !tracks.some((track) => track.readyState === "live")) return;
    const next = new MediaRecorder(new MediaStream(tracks), mimeType ? { mimeType } : undefined);
    const parts: Blob[] = [];
    chunks = parts;
    startedAt = Date.now();
    next.ondataavailable = (event) => { if (event.data.size) parts.push(event.data); };
    next.start();
    recorder = next;
    timer = setTimeout(() => { void take().then((clip) => { if (clip) onClip(clip); }); start(); }, CLIP_MS);
  };
  return { start, take };
}

export const canShareTab = () => typeof navigator.mediaDevices?.getDisplayMedia === "function";

/** YouTube does not let a page read its player, so the viewer shares this tab instead. */
export async function shareTab() {
  const devices = navigator.mediaDevices as MediaDevices & { setCaptureHandleConfig?: (config: object) => void };
  const handle = `maya-${Math.random().toString(36).slice(2)}`;
  try { devices.setCaptureHandleConfig?.({ handle, permittedOrigins: [window.location.origin] }); } catch { /* optional */ }
  const stream = await devices.getDisplayMedia({ video: { frameRate: 5 }, audio: true, preferCurrentTab: true, selfBrowserSurface: "include" } as DisplayMediaStreamOptions);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & { getCaptureHandle?: () => { handle?: string } | null };
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  return { stream, video, isThisTab: track.getCaptureHandle?.()?.handle === handle };
}
