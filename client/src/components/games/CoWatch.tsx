import { captureFrame, canShareTab, createClipRecorder, shareTab, toDataUrl, type ClipRecorder } from "@/lib/mayaVideoSenses";
import { youtubeId } from "@/lib/mayaActivityUtils";
import { followYouTube } from "@/lib/youtubePlayer";
import { useMayaName } from "@/lib/mayaName";
import { trpc } from "@/lib/trpc";
import { Eye, EyeOff, FolderOpen, Loader2, Play, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

type Source = { kind: "youtube"; id: string; url: string } | { kind: "file"; url: string; name: string };
type Clock = { at: number; duration: number; playing: boolean; title: string };
type Moment = { at: number; heard?: string; seen?: string };
type Line = { id: number; from: "you" | "maya"; at: number; text: string };

const IDLE: Clock = { at: 0, duration: 0, playing: false, title: "" };
// Groq allows far fewer image requests than sound clips, so Maya listens all the time and looks now and then.
const FIRST_LOOK_SECONDS = 25;
const LOOK_EVERY_SECONDS = 150;
const QUESTIONS = ["What’s happening here?", "What do you think of this?", "Catch me up so far"];

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export default function CoWatch() {
  const name = useMayaName();
  const utils = trpc.useUtils();
  const watch = trpc.maya.watchVideo.useMutation();
  const saveSession = trpc.maya.saveYoutubeSession.useMutation();
  const [source, setSource] = useState<Source | null>(null);
  const [link, setLink] = useState("");
  const [question, setQuestion] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [asking, setAsking] = useState(false);
  const [remarks, setRemarks] = useState(true);
  const [senses, setSenses] = useState({ sees: false, hears: false });
  const [problem, setProblem] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const readClock = useRef<() => Clock>(() => IDLE);
  const lastClock = useRef<Clock>(IDLE);
  const moments = useRef<Moment[]>([]);
  const recorder = useRef<ClipRecorder | null>(null);
  const shared = useRef<Awaited<ReturnType<typeof shareTab>> | null>(null);
  const untilLook = useRef(FIRST_LOOK_SECONDS);
  const busy = useRef(false);
  // Replies that arrive after the viewer changes video belong to the old one.
  const session = useRef(0);
  const lineId = useRef(0);

  const remember = (moment: Moment) => { if (moment.heard || moment.seen) moments.current = [...moments.current, moment].slice(-40); };
  const say = (from: Line["from"], at: number, text: string) => setLines((current) => [...current, { id: ++lineId.current, from, at, text }]);
  const title = () => (source?.kind === "file" ? source.name : lastClock.current.title).slice(0, 200) || undefined;

  const hear = async (clip: Blob) => {
    const current = session.current;
    const at = lastClock.current.at;
    try {
      const { heard } = await watch.mutateAsync({ at, audio: await toDataUrl(clip) });
      if (current === session.current) remember({ at, heard });
    } catch { /* One missed clip leaves a gap in the notes; the next one still arrives. */ }
  };

  const frameNow = () => {
    if (source?.kind === "file") return videoRef.current ? captureFrame(videoRef.current) : undefined;
    if (!shared.current) return undefined;
    const box = iframeRef.current?.getBoundingClientRect();
    if (!shared.current.isThisTab || !box) return captureFrame(shared.current.video);
    return captureFrame(shared.current.video, { x: box.x / window.innerWidth, y: box.y / window.innerHeight, width: box.width / window.innerWidth, height: box.height / window.innerHeight });
  };

  const look = async () => {
    const frame = frameNow();
    if (!frame || busy.current) return;
    busy.current = true;
    const current = session.current;
    const { at, duration } = lastClock.current;
    try {
      const result = await watch.mutateAsync({ title: title(), at, duration, moments: moments.current, frame });
      if (current !== session.current) return;
      remember({ at, seen: result.seen });
      say("maya", at, result.reply);
    } catch { /* A skipped remark is not worth interrupting the video for. */ }
    finally { busy.current = false; }
  };

  const ask = async (text: string) => {
    const asked = text.trim();
    if (!asked || asking) return;
    setAsking(true);
    busy.current = true;
    setQuestion("");
    const current = session.current;
    const { at, duration, playing } = readClock.current();
    say("you", at, asked);
    const frame = frameNow();
    try {
      const clip = await recorder.current?.take();
      if (playing) recorder.current?.start();
      const result = await watch.mutateAsync({ title: title(), at, duration, moments: moments.current, frame, question: asked, ...(clip ? { audio: await toDataUrl(clip) } : {}) });
      void utils.maya.bootstrap.invalidate();
      if (current !== session.current) return;
      remember({ at, heard: result.heard, seen: result.seen });
      say("maya", at, result.reply);
      untilLook.current = LOOK_EVERY_SECONDS;
    } catch {
      if (current === session.current) { setLines((all) => all.slice(0, -1)); setQuestion(asked); }
      toast.error(`${name} couldn’t answer that just now. Your question is still in the box.`);
    } finally { busy.current = false; setAsking(false); }
  };

  const listenTo = (stream: MediaStream) => {
    recorder.current = createClipRecorder(stream, (clip) => void hear(clip));
    if (lastClock.current.playing) recorder.current?.start();
    return Boolean(recorder.current);
  };

  const stopSharing = () => {
    shared.current?.stream.getTracks().forEach((track) => track.stop());
    shared.current = null;
    void recorder.current?.take();
    recorder.current = null;
    setSenses({ sees: false, hears: false });
  };

  const letMayaWatch = async () => {
    try {
      const next = await shareTab();
      shared.current = next;
      next.stream.getVideoTracks()[0].addEventListener("ended", stopSharing);
      setSenses({ sees: true, hears: listenTo(next.stream) });
      untilLook.current = Math.min(untilLook.current, 5);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "NotAllowedError")) toast.error("This browser could not share the tab.");
    }
  };

  const open = (next: Source | null) => {
    session.current += 1;
    stopSharing();
    if (source?.kind === "file") URL.revokeObjectURL(source.url);
    moments.current = [];
    lastClock.current = IDLE;
    readClock.current = () => IDLE;
    untilLook.current = FIRST_LOOK_SECONDS;
    setLines([]);
    setProblem("");
    setSource(next);
  };
  const openLink = () => {
    const id = youtubeId(link);
    if (!id) { toast.error("That doesn’t look like a YouTube link."); return; }
    open({ kind: "youtube", id, url: link.trim() });
  };

  useEffect(() => {
    if (source?.kind === "file") {
      readClock.current = () => { const video = videoRef.current; return video ? { at: video.currentTime, duration: Number.isFinite(video.duration) ? video.duration : 0, playing: !video.paused && !video.ended, title: source.name } : IDLE; };
      return;
    }
    if (source?.kind !== "youtube" || !iframeRef.current) return;
    let active = true;
    let saved = false;
    const save = () => { if (saved) return; saved = true; saveSession.mutate({ videoUrl: source.url, title: lastClock.current.title.slice(0, 320) || undefined }); };
    // The title arrives shortly after the player does.
    const timer = setTimeout(save, 5000);
    followYouTube(iframeRef.current, (code) => { if (active) setProblem(code === 101 || code === 150 ? "The owner of this video doesn’t allow it to play on other sites." : "YouTube couldn’t play this video."); })
      .then((read) => { if (active && read) readClock.current = read; })
      .catch(() => { if (active) toast.error(`YouTube’s player controls didn’t load, so ${name} can’t follow the time.`); });
    return () => { active = false; clearTimeout(timer); };
  }, [source]);

  const lookRef = useRef(look);
  lookRef.current = look;
  const mayRemark = remarks && senses.sees;
  useEffect(() => {
    if (!source) return;
    const timer = setInterval(() => {
      const now = readClock.current();
      const wasPlaying = lastClock.current.playing;
      lastClock.current = now;
      if (now.playing && !wasPlaying) recorder.current?.start();
      if (!now.playing && wasPlaying) void recorder.current?.take().then((clip) => { if (clip) void hear(clip); });
      if (now.playing && mayRemark && !document.hidden && --untilLook.current <= 0) { untilLook.current = LOOK_EVERY_SECONDS; void lookRef.current(); }
    }, 1000);
    return () => clearInterval(timer);
  }, [source, mayRemark]);

  useEffect(() => { feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight }); }, [lines, asking]);
  const sourceRef = useRef(source);
  sourceRef.current = source;
  useEffect(() => () => {
    session.current += 1;
    shared.current?.stream.getTracks().forEach((track) => track.stop());
    void recorder.current?.take();
    if (sourceRef.current?.kind === "file") URL.revokeObjectURL(sourceRef.current.url);
  }, []);

  const onFilePlaying = () => {
    const video = videoRef.current as (HTMLVideoElement & { captureStream?: () => MediaStream }) | null;
    if (!video || recorder.current) return;
    lastClock.current = readClock.current();
    let hears = false;
    try { hears = Boolean(video.captureStream && listenTo(video.captureStream())); } catch { /* Maya still sees the picture. */ }
    setSenses({ sees: true, hears });
  };

  if (!source) return <>
    <div className="maya-stage-heading"><div><h3>Co-watch</h3><p>Pick something to watch and {name} will follow along.</p></div></div>
    <div className="maya-watch-start">
      <form onSubmit={(event) => { event.preventDefault(); openLink(); }}>
        <label htmlFor="maya-watch-link">A YouTube video</label>
        <div className="maya-inline-form"><input id="maya-watch-link" type="url" inputMode="url" value={link} onChange={(event) => setLink(event.target.value)} placeholder="Paste a YouTube link"/><button type="submit" disabled={!link.trim()}><Play size={15}/> Watch</button></div>
      </form>
      <div>
        <strong>A video on this device</strong>
        <button className="maya-file-button" onClick={() => fileRef.current?.click()}><FolderOpen size={17}/> Choose a video</button>
        <input ref={fileRef} type="file" accept="video/*" hidden aria-label="Choose a video file" onChange={(event) => { const file = event.target.files?.[0]; if (file) open({ kind: "file", url: URL.createObjectURL(file), name: file.name.replace(/\.[^.]+$/, "") }); }}/>
      </div>
      <p>To follow the video, {name} uses still frames and short sound clips. They go to Groq, or pictures to your own AI model if you connected one that sees images, and we don’t keep them. Your questions and {name}’s answers are saved in your chat.</p>
    </div>
  </>;

  const status = senses.sees ? senses.hears ? `${name} can see and hear this` : `${name} can see this, but not hear it` : source.kind === "file" ? `Press play and ${name} will watch too` : `${name} can’t see this yet`;
  return <div className="maya-watch">
    <div className="maya-watch-screen">
      <div className="maya-youtube-frame">
        {source.kind === "youtube"
          ? <iframe ref={iframeRef} src={`https://www.youtube-nocookie.com/embed/${source.id}?enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`} title="YouTube video" referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen/>
          : <video ref={videoRef} src={source.url} controls playsInline onPlaying={onFilePlaying} onError={() => setProblem("This browser can’t play that file. MP4 usually works.")}/>}
      </div>
      {problem && <p className="maya-watch-problem" role="alert">{problem}</p>}
      <div className="maya-watch-bar">
        <span className={senses.sees ? "on" : ""} role="status">{senses.sees ? <Eye size={16}/> : <EyeOff size={16}/>}{status}</span>
        {senses.sees && <label><input type="checkbox" checked={remarks} onChange={(event) => setRemarks(event.target.checked)}/> {name} can chime in</label>}
        <button onClick={() => open(null)}>Change video</button>
      </div>
      {source.kind === "youtube" && !senses.sees && <div className="maya-watch-share">{canShareTab()
        ? <><p>YouTube keeps its player closed to other sites. Share this tab, with its sound on, and {name} can watch with you.</p><button className="maya-primary-button" onClick={() => void letMayaWatch()}><Eye size={16}/> Let {name} watch</button></>
        : <p>This browser can’t share its screen, so {name} only knows the title and the time. Describe what you see, or open a video from this device, which {name} can watch.</p>}</div>}
    </div>
    <section className="maya-watch-chat" aria-label="Chat about this video">
      <div className="maya-watch-feed" ref={feedRef} role="log" tabIndex={0} aria-label="Messages about this video">
        {!lines.length && <p className="maya-watch-hint">Ask about anything on screen.</p>}
        {lines.map((line) => <div key={line.id} className={line.from}><p>{line.text}</p><small>{line.from === "maya" ? name : "You"} at {clock(line.at)}</small></div>)}
        {asking && <div className="maya"><p><span className="maya-dots" role="img" aria-label={`${name} is replying`}><i/><i/><i/></span></p></div>}
      </div>
      <div className="maya-watch-chips">{QUESTIONS.map((text) => <button key={text} disabled={asking} onClick={() => void ask(text)}>{text}</button>)}</div>
      <form className="maya-inline-form" onSubmit={(event) => { event.preventDefault(); void ask(question); }}><input value={question} maxLength={1000} onChange={(event) => setQuestion(event.target.value)} placeholder={`Ask ${name} about this`} aria-label={`Ask ${name} about this video`}/><button type="submit" disabled={asking || !question.trim()} aria-label="Ask">{asking ? <Loader2 className="animate-spin" size={17}/> : <Send size={17}/>}</button></form>
    </section>
  </div>;
}
