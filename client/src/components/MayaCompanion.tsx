import { useAuth } from "@/_core/hooks/useAuth";
import { completeEmailVerificationFromUrl } from "@/lib/supabaseEmailAuth";
import { buildLittleWinMessage, pickConnectionPrompt } from "@/lib/mayaConnectionUtils";
import MayaActivities from "@/components/MayaActivities";
import { MayaDialog } from "@/components/MayaDialog";
import { MayaPortrait } from "@/components/MayaPortrait";
import { MayaContextDrawer } from "@/components/MayaContextDrawer";
import { KnowledgeMap } from "@/components/KnowledgeMap";
import { MayaSettings, type SettingsTab, type ThemeName } from "@/components/settings/MayaSettings";
import { askDeviceModel, type ChatMessage } from "@/lib/mayaDeviceAi";
import { applyLook, forgetLook } from "@/lib/mayaDisplay";
import { MayaNameContext } from "@/lib/mayaName";
import { playReplySound } from "@/lib/mayaSound";
import { trpc } from "@/lib/trpc";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { shouldUseMayaAvatarFallback } from "@/lib/mayaAvatarUtils";
import { closeMayaCall, prepareMayaListening, resolveMayaRecognition, stopMayaListening } from "@/lib/mayaCallControls";
import { applyMayaTheme, canSpeakWith, deliveryStatusLabel, mergeServerMessages, MAYA_VOICE_STYLES, preferredAudioMimeType, safelyCancelSpeech, selectedVoiceSettings, shouldVisuallyGroupMessages } from "@/lib/mayaChatUtils";
import {
  ArrowDown,
  CheckCheck,
  ChevronRight,
  Clock3,
  Gamepad2,
  Heart,
  Share2,
  Lightbulb,
  Loader2,
  MessageCircleHeart,
  Mic,
  MicOff,
  MoreHorizontal,
  Phone,
  Play,
  RotateCcw,
  Send,
  Settings2,
  Smile,
  SmilePlus,
  Waves,
  X,
  type LucideIcon,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { DEFAULT_STARTERS, BUILT_IN_AI, DEFAULT_SETTINGS, mergeSettings, type MenuItem, type SettingsPatch, type MayaSettings as Settings } from "@shared/mayaSettings";
import { createTagFilter, gifPath, isGifMessage, isStickerMessage, MAYA_GIFS, MAYA_REACTIONS, MAYA_STICKERS, type MayaGif } from "@shared/mayaMedia";


type LocalMessage = {
  id: number;
  role: "user" | "maya";
  kind: "text" | "voice" | "photo" | "activity";
  content: string;
  mediaUrl?: string | null;
  emotion?: string | null;
  emotionIntensity?: number | null;
  reactions?: string[] | null;
  createdAt?: Date | string;
  status?: "pending" | "failed";
};

type ContextPanel = "chat" | "memories" | "mood";
type CompanionTone = "soft and reassuring" | "playful and cheeky" | "honest and direct" | "quiet and spacious";

const COMPANION_TONES: Array<{ tone: CompanionTone; label: string; description: string }> = [
  { tone: "soft and reassuring", label: "Soft", description: "Gentle and comforting" },
  { tone: "playful and cheeky", label: "Playful", description: "Warm mischief, lightly" },
  { tone: "honest and direct", label: "Honest", description: "Clear, kind, no fluff" },
  { tone: "quiet and spacious", label: "Quiet", description: "More room to think" },
];

function shortTime(value?: Date | string, clock: Settings["chat"]["clock"] = "auto") {
  if (!value) return "now";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "now" : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", ...(clock === "auto" ? {} : { hour12: clock === "12" }) });
}

function dayLabel(value?: Date | string) {
  if (!value) return "Today";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Today";
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: date.getFullYear() !== today.getFullYear() ? "numeric" : undefined });
}

function dayKey(value?: Date | string) {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? "today" : date.toDateString();
}

function cleanForSpeech(text: string) {
  return text.replace(/[*_`#]/g, "").replace(/\[(.*?)\]\(.*?\)/g, "$1");
}

function Avatar({ src, mood = "calm", size = "md" }: { src?: string | null; mood?: string | null; size?: "sm" | "md" | "lg" }) {
  const [imageUnavailable, setImageUnavailable] = useState(() => shouldUseMayaAvatarFallback(src));
  const dimensions = size === "sm" ? "h-10 w-10" : size === "lg" ? "h-20 w-20" : "h-11 w-11";
  useEffect(() => setImageUnavailable(shouldUseMayaAvatarFallback(src)), [src]);
  return <div className={`relative shrink-0 ${dimensions}`}>
    {imageUnavailable ? (
      <MayaPortrait/>
    ) : (
      <img src={src || undefined} alt="Maya" onError={() => setImageUnavailable(true)} className="maya-portrait object-cover" />
    )}
    <span className={`maya-mood-dot maya-mood-${mood?.toLowerCase() || "calm"}`} aria-hidden="true"/>
  </div>;
}

export default function MayaCompanion() {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const utils = trpc.useUtils();
  const bootstrap = trpc.maya.bootstrap.useQuery(undefined, { enabled: isAuthenticated });
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [messageText, setMessageText] = useState("");
  const [activePanel, setActivePanel] = useState<ContextPanel>("chat");
  const [showVoicePicker, setShowVoicePicker] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [showKnowledge, setShowKnowledge] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [ai, setAi] = useState(BUILT_IN_AI);
  const [showActivities, setShowActivities] = useState(false);
  const [showConnection, setShowConnection] = useState(false);
  const [showCall, setShowCall] = useState(false);
  const [voiceStyle, setVoiceStyle] = useState(0);
  const [selectedTheme, setSelectedTheme] = useState<ThemeName>("violet");
  const [isRecording, setIsRecording] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [failedSend, setFailedSend] = useState<{ text: string; messageId: number } | null>(null);
  const [reactionTarget, setReactionTarget] = useState<number | null>(null);
  const [callTranscript, setCallTranscript] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [callStatus, setCallStatus] = useState<"ready" | "listening" | "thinking" | "speaking">("ready");
  const [speechVoices, setSpeechVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [showEmailSignIn, setShowEmailSignIn] = useState(false);
  const [email, setEmail] = useState("");
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
  const [isEmailPending, setIsEmailPending] = useState(false);
  const [littleWin, setLittleWin] = useState("");
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const isTouch = useMediaQuery("(hover: none) and (pointer: coarse)");
  const isPhone = useMediaQuery("(max-width: 760px), (max-width: 960px) and (max-height: 480px)");
  const canDockPanel = useMediaQuery("(min-width: 1180px)");
  const messageAreaRef = useRef<HTMLDivElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const followLatestRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<any>(null);
  const isStreamingRef = useRef(false);
  const callOpenRef = useRef(false);
  const speechTurnRef = useRef(0);
  const listenRef = useRef(() => {});
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const streamTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const memoriesQuery = trpc.maya.memories.useQuery(undefined, { enabled: isAuthenticated && activePanel === "memories" });
  const voiceMutation = trpc.maya.processVoiceNote.useMutation();
  const reactionMutation = trpc.maya.setReaction.useMutation();
  const mediaMutation = trpc.maya.sendMedia.useMutation();
  const dailyCheckInMutation = trpc.maya.openDailyCheckIn.useMutation();
  const preferencesMutation = trpc.maya.updatePreferences.useMutation();
  const settingsMutation = trpc.maya.updateSettings.useMutation({ scope: { id: "maya-settings" } });
  const learningPrompts = trpc.maya.learningPrompts.useMutation();
  const saveLearned = trpc.maya.saveLearned.useMutation();
  const learnFromPast = trpc.maya.learnFromPast.useMutation();
  const addMemory = trpc.maya.addMemory.useMutation();
  const forgetMemory = trpc.maya.forgetMemory.useMutation();
  const companionToneMutation = trpc.maya.setCompanionTone.useMutation();

  const mayaPhoto = bootstrap.data?.preferences?.displayPhoto;
  const latestMaya = [...messages].reverse().find((message) => message.role === "maya");
  const activeMood = latestMaya?.emotion || "calm";
  const companionTone = (bootstrap.data?.relationship?.preferredTone || "soft and reassuring") as CompanionTone;
  const name = settings.companion.name;
  const userFirstName = settings.companion.callMe || user?.name?.split(" ")[0] || "there";
  const chatPreview = messages.length ? messages[messages.length - 1].content || `${name} is writing…` : "Tap to start a private conversation";

  const setStreaming = (streaming: boolean) => { isStreamingRef.current = streaming; setIsStreaming(streaming); };
  useEffect(() => { callOpenRef.current = showCall; }, [showCall]);
  useEffect(() => {
    // A refetch that lands mid-reply would erase the message being streamed; the reply refreshes history when it ends.
    if (bootstrap.data?.messages && !isStreamingRef.current) setMessages((current) => mergeServerMessages(bootstrap.data.messages as LocalMessage[], current));
    // A settings change still on its way to the server is newer than this answer.
    if (bootstrap.data?.settings && !settingsMutation.isPending) { setSettings(bootstrap.data.settings); applyLook(bootstrap.data.settings.look); }
    if (bootstrap.data?.ai) setAi(bootstrap.data.ai);
    if (bootstrap.data?.preferences) {
      setVoiceStyle(bootstrap.data.preferences.voiceStyle);
      const theme = bootstrap.data.preferences.theme as ThemeName;
      setSelectedTheme(theme);
      document.documentElement.dataset.mayaTheme = theme;
    }
  }, [bootstrap.data]);

  // Clicking into a video frame also blurs the window, but the page still has the focus then.
  useEffect(() => {
    if (!settings.chat.hideAway) return;
    const check = () => { if (document.hidden || !document.hasFocus()) document.documentElement.dataset.away = ""; else delete document.documentElement.dataset.away; };
    const events = [[window, "blur"], [window, "focus"], [document, "visibilitychange"]] as const;
    events.forEach(([target, event]) => target.addEventListener(event, check));
    return () => { events.forEach(([target, event]) => target.removeEventListener(event, check)); delete document.documentElement.dataset.away; };
  }, [settings.chat.hideAway]);

  const hasMessages = messages.length > 0;
  const followLatest = (follow: boolean) => { followLatestRef.current = follow; setAwayFromLatest(!follow); };
  // Follow new text, loading images and the on-screen keyboard, unless the reader has scrolled up.
  useEffect(() => {
    const area = messageAreaRef.current;
    const thread = threadRef.current;
    if (!area || !thread || !hasMessages) return;
    const observer = new ResizeObserver(() => { if (followLatestRef.current) area.scrollTop = area.scrollHeight; });
    observer.observe(area);
    observer.observe(thread);
    return () => observer.disconnect();
  }, [hasMessages, isAuthenticated]);
  const onMessageScroll = () => {
    const area = messageAreaRef.current;
    if (!area) return;
    const movedUp = area.scrollTop < lastScrollTopRef.current - 1;
    lastScrollTopRef.current = area.scrollTop;
    const nearLatest = area.scrollHeight - area.scrollTop - area.clientHeight < 80;
    if (nearLatest !== followLatestRef.current && (nearLatest || movedUp)) followLatest(nearLatest);
  };
  const jumpToLatest = () => {
    messageAreaRef.current?.scrollTo({ top: messageAreaRef.current.scrollHeight, behavior: "smooth" });
    if (!isTouch) composerRef.current?.focus();
  };
  useEffect(() => {
    const textarea = composerRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 124)}px`;
  }, [messageText]);
  useEffect(() => {
    const hydrateVoices = () => setSpeechVoices(window.speechSynthesis?.getVoices?.() || []);
    hydrateVoices();
    window.speechSynthesis?.addEventListener?.("voiceschanged", hydrateVoices);
    return () => window.speechSynthesis?.removeEventListener?.("voiceschanged", hydrateVoices);
  }, []);
  useEffect(() => {
    void completeEmailVerificationFromUrl().then((completed) => {
      if (completed) void utils.auth.me.invalidate();
    }).catch((error) => toast.error(error instanceof Error ? error.message : "Email verification could not be completed."));
  }, [utils.auth.me]);
  useEffect(() => () => {
    if (streamTimerRef.current) clearTimeout(streamTimerRef.current);
    recognitionRef.current?.stop?.();
    safelyCancelSpeech(window.speechSynthesis);
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      // Open dialogs handle Escape themselves.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (reactionTarget !== null) setReactionTarget(null);
      else setActivePanel("chat");
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [reactionTarget]);

  const speak = (text: string, styleIndex = voiceStyle) => {
    const synthesis = window.speechSynthesis;
    if (!canSpeakWith(synthesis) || !("SpeechSynthesisUtterance" in window)) { toast.error("Speech playback is not available in this browser."); return; }
    const style = selectedVoiceSettings(styleIndex, speechVoices.length);
    const turn = ++speechTurnRef.current;
    synthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleanForSpeech(text));
    utterance.rate = style.rate * settings.voice.speed;
    utterance.pitch = Math.min(2, style.pitch * settings.voice.pitch);
    const preferredVoice = speechVoices.find((voice) => voice.voiceURI === settings.voice.uri) ?? speechVoices[style.voiceIndex];
    if (preferredVoice) utterance.voice = preferredVoice;
    utterance.onstart = () => setCallStatus("speaking");
    utterance.onend = () => {
      // Speech that was cut short by a newer reply, the microphone or hanging up must not start listening.
      if (turn !== speechTurnRef.current) return;
      setCallStatus("ready");
      listenAgain();
    };
    utterance.onerror = () => setCallStatus("ready");
    synthesis.speak(utterance);
  };

  const listenAgain = () => { if (callOpenRef.current && settingsRef.current.voice.handsFree) listenRef.current(); };

  const postJson = async (path: string, body: object) => {
    const response = await fetch(path, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload) throw new Error(payload?.error || "Maya needs a moment.");
    return payload;
  };

  /** Runs learning prompts on the user's own model, in this browser. */
  const learnOnDevice = async (request: { past: boolean; latest?: string }) => {
    let added = 0;
    for (const messages of await learningPrompts.mutateAsync(request)) added += (await saveLearned.mutateAsync({ raw: await askDeviceModel(ai, messages as ChatMessage[]) })).added;
    return added;
  };
  const learnFromPastChats = async () => {
    const added = ai.mode === "device" ? await learnOnDevice({ past: true }) : (await learnFromPast.mutateAsync()).added;
    void utils.maya.knowledge.invalidate();
    return added;
  };

  const changeSettings = (patch: SettingsPatch) => {
    const before = settingsRef.current;
    const next = mergeSettings(before, patch);
    settingsRef.current = next;
    setSettings(next);
    applyLook(next.look);
    settingsMutation.mutate(patch, {
      onSuccess: () => void utils.maya.bootstrap.invalidate(),
      onError: (error) => { setSettings(before); applyLook(before.look); toast.error(error.message || "That setting could not be saved."); },
    });
  };

  const submitMessage = async (content = messageText, speakAfter = false, retryMessageId?: number, original = messages.find((item) => item.id === retryMessageId)) => {
    const trimmed = content.trim();
    if (!trimmed || isStreamingRef.current) return;
    const optimisticId = -Date.now();
    const optimisticMessage: LocalMessage = { id: optimisticId, role: "user", kind: original?.kind ?? "text", mediaUrl: original?.mediaUrl, content: trimmed, createdAt: new Date(), status: "pending" };
    let userMessageId = optimisticId;
    if (content === messageText) setMessageText("");
    setFailedSend(null);
    setAnnouncement("");
    followLatest(true);
    if (!isTouch && !speakAfter && !showActivities) composerRef.current?.focus();
    setMessages((current) => [...current.filter((item) => item.id !== retryMessageId), optimisticMessage]);
    setStreaming(true);
    if (showCall) setCallStatus("thinking");
    let assistantStarted = false;
    try {
      let completedReply: LocalMessage | null = null;
      let sentMedia: LocalMessage | null = null;
      let addedReactions: { id: number; reactions: string[] } | null = null;
      const showSaved = (saved: LocalMessage) => { userMessageId = saved.id; setMessages((current) => current.map((item) => item.id === optimisticId ? saved : item)); };
      const showDelta = (delta: string) => {
        if (!assistantStarted) {
          assistantStarted = true;
          setMessages((current) => [...current, { id: optimisticId - 1, role: "maya", kind: "text", content: delta, createdAt: new Date() }]);
        } else setMessages((current) => current.map((message) => message.id === optimisticId - 1 ? { ...message, content: `${message.content}${delta}` } : message));
      };
      const showDone = (payload: { mayaMessage: LocalMessage; mediaMessage?: LocalMessage; reactions?: string[]; userMessageId: number }) => {
        completedReply = payload.mayaMessage;
        sentMedia = payload.mediaMessage ?? null;
        if (payload.reactions) addedReactions = { id: payload.userMessageId, reactions: payload.reactions };
      };
      const consumeFrame = (frame: string) => {
        const event = frame.split("\n").find((line) => line.startsWith("event:"))?.slice(6).trim();
        const data = frame.split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
        if (!event || !data) return;
        let payload: any;
        try { payload = JSON.parse(data); } catch { throw new Error("Maya sent an incomplete reply. Please try again."); }
        if (event === "user") showSaved(payload as LocalMessage);
        if (event === "delta") showDelta(payload.delta);
        if (event === "done") showDone(payload);
        if (event === "error") throw new Error(payload.message || "Maya could not reply just now.");
      };
      const answerFromServer = async (savedId?: number) => {
        const response = await fetch("/api/maya/stream", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: trimmed, ...(savedId && savedId > 0 ? { retryMessageId: savedId } : {}) }) });
        if (!response.ok || !response.body) throw new Error((await response.json().catch(() => ({ error: "Maya needs a moment." }))).error);
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() || "";
          frames.forEach(consumeFrame);
        }
        if (buffer.trim()) consumeFrame(buffer);
      };
      if (ai.mode === "device") {
        const prepared = await postJson("/api/maya/prepare", { content: trimmed, ...(retryMessageId && retryMessageId > 0 ? { retryMessageId } : {}) });
        showSaved(prepared.userMessage);
        let reply: string | undefined;
        try {
          const visible = createTagFilter(showDelta);
          reply = await askDeviceModel(ai, prepared.messages, visible.push);
          visible.end();
        } catch (error) { if (!ai.fallback || assistantStarted) throw error; }
        if (reply === undefined) await answerFromServer(prepared.userMessage.id);
        else {
          const saved = await postJson("/api/maya/complete", { userMessageId: prepared.userMessage.id, reply });
          showDone(saved);
          if (saved.learns) void learnOnDevice({ past: false, latest: trimmed }).catch(() => undefined);
        }
      } else await answerFromServer(retryMessageId);
      const finalReply = completedReply as LocalMessage | null;
      if (finalReply) {
        setMessages((current) => assistantStarted ? current.map((message) => message.id === optimisticId - 1 ? finalReply : message) : [...current, finalReply]);
        const media = sentMedia as LocalMessage | null;
        const reacted = addedReactions as { id: number; reactions: string[] } | null;
        if (media) setMessages((current) => [...current, media]);
        if (reacted) setMessages((current) => current.map((message) => message.id === reacted.id ? { ...message, reactions: reacted.reactions } : message));
        if (!callOpenRef.current && settings.chat.sound && !settings.voice.readAloud) playReplySound();
        if (!callOpenRef.current && settings.voice.readAloud && finalReply.kind !== "activity") speak(finalReply.content);
        if (!callOpenRef.current) setAnnouncement(`${name}: ${[finalReply.content, media?.content].filter(Boolean).join(". ")}`);
        if (speakAfter && callOpenRef.current) { setCallStatus("ready"); if (finalReply.kind !== "activity") speak(finalReply.content); else listenAgain(); }
      } else if (!assistantStarted) throw new Error("Maya's reply did not complete. Please try again.");
      if (showCall) setCallTranscript("");
      void utils.maya.knowledge.invalidate();
      setStreaming(false);
      void utils.maya.bootstrap.invalidate();
      void utils.maya.memories.invalidate();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Maya needs a moment. Please try again.";
      const failedId = userMessageId;
      setMessages((current) => current.filter((item) => item.id !== optimisticId - 1).map((item) => item.id === failedId ? { ...item, status: "failed" } : item));
      setFailedSend({ text: trimmed, messageId: failedId });
      toast.error(message);
      setCallStatus("ready");
    } finally { setStreaming(false); }
  };

  const reactToMessage = (messageId: number, emoji: string) => {
    reactionMutation.mutate({ messageId, emoji }, {
      onSuccess: (reactions) => { setMessages((current) => current.map((message) => message.id === messageId ? { ...message, reactions } : message)); setReactionTarget(null); },
      onError: (error) => toast.error(error.message || "Reaction could not be saved."),
    });
  };

  const sendMedia = (input: { type: "GIF"; gif: MayaGif["id"] } | { type: "sticker"; sticker: (typeof MAYA_STICKERS)[number] }) => {
    if (isStreamingRef.current) { toast.info(`Let ${name} finish replying first.`); return; }
    mediaMutation.mutate(input, {
      onSuccess: (saved) => {
        const message = saved as LocalMessage;
        setShowMediaPicker(false);
        setMessages((current) => [...current, message]);
        // The picture is already saved; this asks Maya to answer that same message.
        void submitMessage(message.content, false, message.id, message);
      },
      onError: (error) => toast.error(error.message || "That media message could not be sent."),
    });
  };

  const startDailyCheckIn = () => {
    if (isStreamingRef.current) { toast.info(`Let ${name} finish replying first.`); return; }
    const checkInDate = new Date().toISOString().slice(0, 10);
    dailyCheckInMutation.mutate({ checkInDate }, {
      onSuccess: ({ created }) => {
        if (!created) { toast.info("You’ve already opened today’s gentle check-in."); return; }
        // On smaller screens the journal would cover Maya's question.
        setActivePanel(canDockPanel ? "mood" : "chat");
        void submitMessage("Maya, it’s my daily check-in. Please ask me one warm, thoughtful question about how I’m feeling today, then listen without rushing me.");
      },
      onError: (error) => toast.error(error.message || "Today’s check-in could not be opened."),
    });
  };

  const updateVoiceStyle = (nextStyle: number) => {
    const selected = selectedVoiceSettings(nextStyle, speechVoices.length);
    setVoiceStyle(selected.styleIndex);
    preferencesMutation.mutate({ voiceStyle: selected.styleIndex }, { onError: () => toast.error("Voice preference could not be saved.") });
    speak(selected.preview, selected.styleIndex);
  };

  const changeTheme = (theme: ThemeName) => {
    setSelectedTheme(theme);
    applyMayaTheme(document.documentElement, theme);
    preferencesMutation.mutate({ theme }, { onError: () => toast.error("Theme preference could not be saved.") });
  };

  const changeCompanionTone = (tone: CompanionTone) => {
    companionToneMutation.mutate({ tone }, {
      onSuccess: () => { void utils.maya.bootstrap.invalidate(); toast.success(`${name} will keep things ${tone}.`); },
      onError: (error) => toast.error(error.message || "Maya couldn't save that tone right now."),
    });
  };

  const shareLittleWin = () => {
    const win = littleWin.trim();
    if (!win) return;
    setLittleWin("");
    setShowConnection(false);
    void submitMessage(buildLittleWinMessage(win));
  };

  const startConnectionPrompt = () => {
    const prompt = pickConnectionPrompt();
    setShowConnection(false);
    void submitMessage(prompt);
  };

  const stopRecording = () => { if (recorderRef.current?.state === "recording") recorderRef.current.stop(); };
  const toggleRecording = async () => {
    if (isRecording) { stopRecording(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = preferredAudioMimeType((mimeType) => MediaRecorder.isTypeSupported(mimeType));
      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size > 0) chunksRef.current.push(event.data); };
      recorder.onstop = () => {
        setIsRecording(false);
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (!blob.size) { toast.error("That recording was empty. Please try again."); return; }
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result !== "string") return;
          voiceMutation.mutate({ audioData: reader.result, fileName: "maya-voice-note.webm", language: settings.companion.language === "hindi" ? "hi" : "en" }, {
            onSuccess: async ({ userMessage }) => {
              const message = userMessage as LocalMessage;
              // The recording is saved. If Maya is still answering something else, she gets to this next.
              while (isStreamingRef.current) await new Promise((resolve) => setTimeout(resolve, 200));
              followLatest(true);
              setMessages((current) => [...current.filter((item) => item.id !== message.id), message]);
              void submitMessage(message.content, false, message.id, message);
            },
            onError: (error) => toast.error(error.message || "Maya couldn't process that voice note. Please try again."),
          });
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch { toast.error("Microphone access is needed to send a voice note."); }
  };

  const stopListening = () => stopMayaListening(recognitionRef.current, setIsListening, setCallStatus);
  const startListening = () => {
    const Recognition = resolveMayaRecognition((window as any).SpeechRecognition, (window as any).webkitSpeechRecognition, () => toast.error("Live transcription works in browsers that support Web Speech API. You can still use voice notes."));
    if (!Recognition) return;
    speechTurnRef.current += 1;
    prepareMayaListening(window.speechSynthesis);
    const recognition = new Recognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = settings.voice.listenIn;
    recognition.onstart = () => { setIsListening(true); setCallStatus("listening"); };
    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results).map((part: any) => part[0].transcript).join("");
      setCallTranscript(transcript);
      if (event.results[event.results.length - 1]?.isFinal && transcript.trim()) { setIsListening(false); void submitMessage(transcript, true); }
    };
    recognition.onerror = (event: any) => { setIsListening(false); setCallStatus("ready"); if (event?.error === "aborted" || (event?.error === "no-speech" && settings.voice.handsFree)) return; toast.error("I couldn't hear that clearly. Try once more?"); };
    recognition.onend = () => { setIsListening(false); setCallStatus((status) => status === "listening" ? "ready" : status); };
    recognitionRef.current = recognition;
    recognition.start();
  };

  listenRef.current = startListening;

  const panelTitle = activePanel === "memories" ? "Memories" : "Mood journal";
  const drawerContent = activePanel !== "chat" ? <MayaContextDrawer panel={activePanel} memories={memoriesQuery.data || []} memoryStatus={memoriesQuery.isLoading ? "loading" : memoriesQuery.isError ? "error" : "ready"} moodEntries={bootstrap.data?.mood?.slice(0, 14) || []} sessions={bootstrap.data?.dailyCheckIns || []} onDailyCheckIn={startDailyCheckIn} name={name} onKnowledge={() => setShowKnowledge(true)} onAdd={async (detail) => { await addMemory.mutateAsync({ detail }); await utils.maya.memories.invalidate(); }} onForget={(id) => forgetMemory.mutate({ id }, { onSuccess: () => void utils.maya.memories.invalidate(), onError: (error) => toast.error(error.message) })} /> : null;

  const menu = ([
    ["memories", "Memories", Heart, () => setActivePanel("memories")],
    ["knowledge", "Knowledge map", Share2, () => setShowKnowledge(true)],
    ["mood", "Mood journal", Waves, () => setActivePanel("mood")],
    ["checkIn", "Daily check-in", Lightbulb, startDailyCheckIn],
    ["connection", "Connection", MessageCircleHeart, () => setShowConnection(true)],
    ["games", "Games and co-watch", Gamepad2, () => setShowActivities(true)],
  ] satisfies Array<[MenuItem, string, LucideIcon, () => void]>).filter(([key]) => !settings.chat.hiddenMenu.includes(key));

  const signOut = async () => {
    try {
      await logout();
      forgetLook();
      // A full reload clears every private message and cached query held in memory.
      window.location.assign("/");
    } catch { toast.error("Maya could not sign you out. Please try again."); }
  };

  const requestEmailVerification = async () => {
    setIsEmailPending(true);
    setEmailStatus(null);
    try {
      const response = await fetch("/api/auth/request-email-verification", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const payload = await response.json() as { error?: string; signedIn?: boolean };
      if (!response.ok) throw new Error(payload.error || "Maya could not send that email.");
      if (payload.signedIn) { await utils.auth.me.invalidate(); return; }
      setEmailStatus("Check your inbox for Maya’s secure sign-in link.");
    } catch (error) {
      setEmailStatus(error instanceof Error ? error.message : "Maya could not send that email.");
    } finally {
      setIsEmailPending(false);
    }
  };

  if (loading) return <div className="maya-loading" role="status"><Loader2 className="animate-spin"/><span>Opening Maya…</span></div>;
  if (!isAuthenticated) return <main className="maya-landing"><header className="maya-landing-header"><div className="maya-brand">Maya</div><button className="maya-text-button" onClick={() => setShowEmailSignIn(true)}>Sign in</button></header><div className="maya-hero-content"><div><h1>A little more seen. A little less alone.</h1><p className="lead">Maya is a warm AI companion for real conversations, voice notes, games, and small things worth remembering.</p><button className="maya-primary-button" onClick={() => setShowEmailSignIn(true)}>Meet Maya</button><p className="maya-privacy-note">Maya is an AI companion, not emergency or professional support.</p></div><div className="maya-preview" role="img" aria-label="Example conversation with Maya"><div className="maya-preview-header"><Avatar size="md"/><strong>Maya</strong></div><p className="me">long day. kaam khatam hi nahi hua</p><p>Uff. Did you at least get a proper lunch?</p><p className="me">chai counts right</p><p>Chai is a mood, not a meal. Go eat something, then tell me the worst part of today.</p></div></div>{showEmailSignIn && <MayaDialog title="Sign in with your email" closeLabel="Close" dismissOutside={false} onClose={() => setShowEmailSignIn(false)}><p>There’s no password to remember.</p><form onSubmit={(event) => { event.preventDefault(); void requestEmailVerification(); }}><input className="maya-email-input" type="email" required autoFocus autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" aria-label="Email address"/><button type="submit" className="maya-primary-button" disabled={isEmailPending || !email.trim()}>{isEmailPending ? "One moment…" : "Continue"}</button><p className="maya-privacy-note" role="status">{emailStatus}</p></form></MayaDialog>}</main>;

  return <MayaNameContext.Provider value={name}><main className={`maya-messenger ${activePanel !== "chat" && canDockPanel ? "with-panel" : ""}`}>
    <a className="maya-skip-link" href="#maya-composer" onClick={(event) => { event.preventDefault(); composerRef.current?.focus(); }}>Skip to the message box</a>
    <p className="sr-only" role="status">{isStreaming ? `${name} is typing` : announcement}</p>
    <aside className="maya-chat-list" aria-label="Conversations">
      <header><div className="maya-brand">Maya</div><button className="maya-list-settings" onClick={() => setSettingsTab(isPhone ? "account" : "look")} aria-label="Open settings" title="Settings"><Settings2 size={18}/></button></header>
      <button className="maya-conversation active" onClick={() => setActivePanel("chat")}><Avatar src={mayaPhoto} mood={activeMood} size="md"/><span className="maya-conversation-copy"><strong>{name}</strong><small>{isStreaming ? `${name} is typing…` : settings.chat.showPreview ? chatPreview : "Private conversation"}</small></span><time>{messages.length ? shortTime(messages[messages.length - 1].createdAt, settings.chat.clock) : ""}</time></button>
      {menu.length > 0 && <div className="maya-list-utilities">{menu.map(([key, label, Icon, open]) => <button key={key} onClick={open} aria-pressed={key === "memories" || key === "mood" ? activePanel === key : undefined}><Icon size={17}/> {label}</button>)}</div>}
      <p className="maya-list-footnote">Your companion chat is private to your signed-in account.</p>
    </aside>

    <section className="maya-chat-pane">
      <header className="maya-chat-header"><div className="flex items-center gap-3"><Avatar src={mayaPhoto} mood={activeMood} size="sm"/><div><h1>{name}</h1><p>{isStreaming ? "Typing…" : activeMood === "caring" ? "Listening closely" : "Online"}</p></div></div><div className="maya-header-actions"><button className="maya-icon-button" onClick={() => setShowActivities(true)} aria-label={`Play or watch with ${name}`} title="Games and co-watch"><Gamepad2 size={20}/></button><button className="maya-icon-button" onClick={() => { setShowCall(true); speak(`Hey ${userFirstName}, I’m here. What’s on your mind?`); }} aria-label={`Call ${name}`} title="Call"><Phone size={19}/></button><button className="maya-icon-button maya-mobile-only" onClick={() => setSettingsTab(isPhone ? "account" : "look")} aria-label="More options"><MoreHorizontal size={20}/></button></div></header>

      <div className="maya-message-area" ref={messageAreaRef} onScroll={onMessageScroll} role="region" aria-label="Conversation" tabIndex={0}><div ref={threadRef} className={`maya-thread ${hasMessages ? "has-messages" : ""}`}>
        {!hasMessages && bootstrap.isLoading && <div className="maya-skeleton" role="status" aria-label="Loading your conversation"><i/><i/><i/><i/></div>}
        {!hasMessages && bootstrap.isError && <div className="maya-empty-conversation"><Avatar src={mayaPhoto} mood="thoughtful" size="lg"/><h2>Your chat didn’t load</h2><p>Nothing is lost. Check your connection and try again.</p><button className="maya-primary-button" disabled={bootstrap.isFetching} onClick={() => void bootstrap.refetch()}>{bootstrap.isFetching ? "Loading…" : "Reload chat"}</button></div>}
        {!hasMessages && bootstrap.isSuccess && <div className="maya-empty-conversation"><Avatar src={mayaPhoto} mood="joyful" size="lg"/><h2>{settings.chat.greeting || <>Hey {userFirstName}. <br/>How are you, really?</>}</h2><p>Say anything. This chat is just for you.</p><div className="maya-suggestion-grid">{(settings.chat.starters.length ? settings.chat.starters : DEFAULT_STARTERS).map((prompt) => <button key={prompt} onClick={() => void submitMessage(prompt)}>{prompt}</button>)}</div></div>}
        {messages.map((message, index) => <Fragment key={message.id}>{(index === 0 || dayKey(message.createdAt) !== dayKey(messages[index - 1]?.createdAt)) && <div className="maya-date-divider"><span>{dayLabel(message.createdAt)}</span></div>}<article className={`maya-message ${message.role === "user" ? "from-user" : "from-maya"} ${message.id < 0 ? "entering" : ""} ${message.status === "failed" ? "failed" : ""} ${shouldVisuallyGroupMessages(messages[index - 1], message) ? "grouped" : ""}`}><div className="maya-message-stack"><div className="maya-bubble">
          {message.kind === "activity" && isGifMessage(message.content) && message.mediaUrl && <img className="maya-gif" src={message.mediaUrl} alt={message.content === "GIF" ? "GIF" : message.content}/>}
          {message.kind === "activity" && isStickerMessage(message.content) && <div className="maya-sticker" role="img" aria-label={message.content}>{message.content.replace("Sticker: ", "")}</div>}
          {message.kind === "voice" && message.role === "user" && <div className="maya-voice-label"><Waves size={14}/> Voice note · written down for {name}</div>}
          {message.kind !== "activity" && <p>{message.content || (message.role === "maya" && isStreaming ? <span className="maya-dots"><i/><i/><i/></span> : "")}</p>}
        </div><div className="maya-message-meta">{settings.chat.showListen && message.role === "maya" && message.kind !== "activity" && message.content && !(isStreaming && index === messages.length - 1) && <button className="maya-listen-button" onClick={() => speak(message.content)} aria-label={`Listen to ${name}'s reply`}><Play size={11}/> Listen</button>}{settings.chat.showTimes && <span>{shortTime(message.createdAt, settings.chat.clock)}</span>}{message.role === "user" && <span className={message.status === "failed" ? "maya-message-failed" : "maya-delivery"} aria-label={deliveryStatusLabel(message.status)} title={deliveryStatusLabel(message.status)}>{message.status === "pending" ? <Clock3 size={12}/> : message.status === "failed" ? "Not sent" : <CheckCheck size={14}/>}</span>}</div><div className="maya-reactions"><div className="maya-reaction-chips">{message.reactions?.map((reaction, reactionIndex) => <span key={`${reaction}-${reactionIndex}`}>{reaction}</span>)}</div><button className="maya-add-reaction" disabled={message.id < 0} onClick={() => setReactionTarget(reactionTarget === message.id ? null : message.id)} aria-label="Add reaction" aria-expanded={reactionTarget === message.id}><SmilePlus size={16}/></button>{reactionTarget === message.id && <div className="maya-reaction-picker" role="group" aria-label="Choose a reaction">{(settings.chat.reactions.length ? settings.chat.reactions : MAYA_REACTIONS).map((emoji) => <button key={emoji} onClick={() => reactToMessage(message.id, emoji)} aria-label={`React ${emoji}`}>{emoji}</button>)}</div>}</div></div></article></Fragment>)}
        {(voiceMutation.isPending || (isStreaming && messages[messages.length - 1]?.role === "user")) && <div className="maya-pending" aria-hidden="true"><span className="maya-dots"><i/><i/><i/></span></div>}
        {failedSend && <div className="maya-retry-row" role="alert"><span>Message not delivered.</span><button onClick={() => void submitMessage(failedSend.text, false, failedSend.messageId)}>Try again <RotateCcw size={13}/></button></div>}
      </div></div>

      <footer className="maya-composer">{awayFromLatest && hasMessages && <button className="maya-jump" onClick={jumpToLatest}><ArrowDown size={16}/> Jump to latest</button>}{hasMessages && settings.chat.quickReplies.length > 0 && <div className="maya-quick-replies" role="group" aria-label="Quick replies">{settings.chat.quickReplies.map((text) => <button key={text} disabled={isStreaming} onClick={() => void submitMessage(text)}>{text}</button>)}</div>}<div className="maya-composer-tools"><button onClick={() => setShowMediaPicker(true)} aria-label="Send a GIF or sticker"><Smile size={20}/></button><button className={isRecording ? "recording" : ""} onClick={toggleRecording} aria-label={isRecording ? "Stop recording" : "Record a voice note"}>{isRecording ? <MicOff size={19}/> : <Mic size={19}/>}</button></div><textarea ref={composerRef} id="maya-composer" maxLength={4000} enterKeyHint={isTouch ? "enter" : "send"} value={messageText} onChange={(event) => setMessageText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !isTouch && !event.nativeEvent.isComposing && (settings.chat.enterSends || event.ctrlKey || event.metaKey)) { event.preventDefault(); void submitMessage(); } }} placeholder={`Message ${name}`} rows={1} aria-label={`Message ${name}`}/><button className="maya-send-button" onClick={() => void submitMessage()} disabled={!messageText.trim() || isStreaming} aria-label="Send message">{isStreaming ? <Loader2 className="animate-spin" size={19}/> : <Send size={19}/>}</button><p>{isRecording ? "Recording… tap the microphone to finish" : isStreaming ? `${name} is replying…` : isTouch ? `${name} is an AI and can make mistakes` : settings.chat.enterSends ? "Enter to send · Shift + Enter for a new line" : "Ctrl + Enter to send"}</p></footer>
    </section>

    {activePanel !== "chat" && (canDockPanel
      ? <aside className="maya-context-drawer" aria-label={panelTitle}><button className="maya-drawer-close" onClick={() => setActivePanel("chat")} aria-label="Close panel"><X size={19}/></button>{drawerContent}</aside>
      : <MayaDialog title={panelTitle} hideTitle closeLabel="Close panel" className="maya-context-drawer" backdropClassName="maya-drawer-backdrop" onClose={() => setActivePanel("chat")}>{drawerContent}</MayaDialog>)}

    {settingsTab && <MayaSettings tab={settingsTab} settings={settings} ai={ai} theme={selectedTheme} voiceStyle={voiceStyle} voices={speechVoices} photo={mayaPhoto} email={user?.email} onChange={changeSettings} onAi={setAi} onTheme={changeTheme} onVoicePicker={() => setShowVoicePicker(true)} onTryVoice={() => speak(selectedVoiceSettings(voiceStyle, speechVoices.length).preview)} onConnection={() => { setSettingsTab(null); setShowConnection(true); }} onMemories={() => { setSettingsTab(null); setActivePanel("memories"); }} onMood={() => { setSettingsTab(null); setActivePanel("mood"); }} onCheckIn={() => { setSettingsTab(null); startDailyCheckIn(); }} onKnowledge={() => setShowKnowledge(true)} onLearnPast={learnFromPastChats} onChatCleared={() => { setMessages([]); setFailedSend(null); void utils.maya.bootstrap.invalidate(); }} onReplace={(next) => { setSettings(next); applyLook(next.look); void utils.maya.bootstrap.invalidate(); }} onSignOut={() => void signOut()} onClose={() => setSettingsTab(null)}/>}
    {showKnowledge && <KnowledgeMap onClose={() => setShowKnowledge(false)} onLearnPast={learnFromPastChats}/>}

    {showConnection && <MayaDialog title="Connection" closeLabel="Close connection space" className="maya-modal maya-connection-modal" onClose={() => setShowConnection(false)}><p>Set the tone, or give the two of you something to talk about.</p><div className="maya-settings-section"><span>How {name} should sound</span><div className="maya-tone-grid">{COMPANION_TONES.map((option) => <button key={option.tone} className={companionTone === option.tone ? "selected" : ""} onClick={() => changeCompanionTone(option.tone)} aria-pressed={companionTone === option.tone}><strong>{option.label}</strong><small>{option.description}</small></button>)}</div></div><div className="maya-settings-section"><span>Today’s little win</span><textarea value={littleWin} onChange={(event) => setLittleWin(event.target.value)} maxLength={300} placeholder="Something small that went right…" aria-label="Today’s little win"/><button className="maya-primary-button" disabled={!littleWin.trim()} onClick={shareLittleWin}>Share with {name}</button></div><div className="maya-settings-section"><span>Not sure what to say?</span><button className="maya-connection-prompt" onClick={startConnectionPrompt}>Give us a good question <ChevronRight size={16}/></button></div></MayaDialog>}

    {showVoicePicker && <MayaDialog title={`${name}’s voice`} closeLabel="Close voice styles" onClose={() => setShowVoicePicker(false)}><p>Tap a style to hear it. Your browser provides the voices, so they vary by device.</p><div className="maya-voice-grid">{MAYA_VOICE_STYLES.map((voice, index) => <button key={voice.name} className={voiceStyle === index ? "selected" : ""} aria-pressed={voiceStyle === index} onClick={() => updateVoiceStyle(index)}><strong>{voice.name}</strong><small>{voice.tagline}</small><Play size={14}/></button>)}</div></MayaDialog>}

    {showMediaPicker && <MayaDialog title="GIFs and stickers" closeLabel="Close GIFs and stickers" onClose={() => setShowMediaPicker(false)}><h3>Stickers</h3><div className="maya-sticker-grid">{MAYA_STICKERS.map((sticker) => <button key={sticker} disabled={mediaMutation.isPending} aria-label={`Send ${sticker}`} onClick={() => sendMedia({ type: "sticker", sticker })}>{sticker}</button>)}</div><h3>GIFs</h3><div className="maya-gif-grid">{MAYA_GIFS.map((gif) => <button key={gif.id} disabled={mediaMutation.isPending} onClick={() => sendMedia({ type: "GIF", gif: gif.id })}><img src={gifPath(gif.id)} alt="" loading="lazy" width="200" height="200"/><span>{gif.label}</span></button>)}</div></MayaDialog>}

    {showActivities && <MayaActivities settings={settings.games} callMe={settings.companion.callMe} onLevel={(level) => changeSettings({ games: { level } })} onClose={() => setShowActivities(false)} onDiscuss={(message) => { setShowActivities(false); void submitMessage(message); }}/>}
    {showCall && <MayaDialog title={`Call with ${name}`} hideTitle closeLabel="End call" className="maya-call-modal" dismissOutside={false} onClose={() => { speechTurnRef.current += 1; callOpenRef.current = false; closeMayaCall(recognitionRef.current, window.speechSynthesis, setIsListening, setCallStatus, setShowCall); }}><Avatar src={mayaPhoto} mood={callStatus === "thinking" ? "thoughtful" : callStatus === "speaking" ? "joyful" : "caring"} size="lg"/><h2 aria-live="polite">{callStatus === "listening" ? "I’m listening…" : callStatus === "thinking" ? "Let me think…" : callStatus === "speaking" ? `${name} is speaking` : `Talk to ${name}`}</h2><p>{callTranscript || (settings.voice.handsFree ? `Just talk. ${name} listens again after each reply.` : "Tap the microphone to talk. You’ll hear the reply out loud.")}</p><div className={`maya-wave-bars ${callStatus === "listening" || callStatus === "speaking" ? "active" : ""}`}>{Array.from({ length: 22 }).map((_, index) => <i key={index} style={{ height: `${18 + ((index * 19) % 36)}px` }}/>)}</div><button className={`maya-call-mic ${isListening ? "live" : ""}`} onClick={isListening ? stopListening : startListening} aria-label={isListening ? "Stop listening" : "Start talking"}>{isListening ? <MicOff size={22}/> : <Mic size={22}/>}</button><small>Works best in Chrome</small></MayaDialog>}
  </main></MayaNameContext.Provider>;
}
