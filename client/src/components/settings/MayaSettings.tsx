import { ChevronRight, Database, FolderOpen, Gamepad2, Heart, ImagePlus, Lightbulb, LogOut, MessageCircle, MessageCircleHeart, Palette, Save, Sparkles, UserRound, Volume2, Waves, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { MayaDialog } from "@/components/MayaDialog";
import { setAppearance, useAppearance, type Appearance } from "@/lib/mayaAppearance";
import { MAYA_VOICE_STYLES } from "@/lib/mayaChatUtils";
import { LOOK_PRESETS, matchesLook, type LookPreset } from "@/lib/mayaDisplay";
import { GAME_GROUPS, visibleGames } from "@/lib/mayaGameList";
import { trpc } from "@/lib/trpc";
import { MAYA_REACTIONS } from "@shared/mayaMedia";
import { DEFAULT_STARTERS, isCharacterInUse, MAX_CHARACTERS, parseLines, parseReactions, toCharacter, type AiConnection, type Character, type MayaSettings as Settings, type MenuItem, type SettingsPatch } from "@shared/mayaSettings";
import { AiSettings } from "./AiSettings";
import { playReplySound, playWinSound } from "@/lib/mayaSound";
import { Choice, DangerButton, Section, Slider, TextField, Toggle } from "./controls";

export type ThemeName = "violet" | "rose" | "ocean" | "sunset";
export type SettingsTab = "look" | "companion" | "chat" | "games" | "ai" | "data" | "account";
const THEMES: Array<{ theme: ThemeName; label: string }> = [{ theme: "violet", label: "Berry" }, { theme: "rose", label: "Coral" }, { theme: "ocean", label: "Ink" }, { theme: "sunset", label: "Amber" }];
const MORE_COLOURS = [["#6d2e5b", "Plum"], ["#a63d57", "Rosewood"], ["#8a5a44", "Cocoa"]] as const;
const TABS: Array<[SettingsTab, string, LucideIcon]> = [["look", "Look", Palette], ["companion", "Personality", Sparkles], ["chat", "Chat and voice", MessageCircle], ["games", "Games", Gamepad2], ["ai", "AI model", Lightbulb], ["data", "Memory and data", Database], ["account", "Account", UserRound]];
const FREQUENCY = [["never", "Never"], ["sometimes", "Sometimes"], ["often", "Often"]] as const;

const FONTS = [["figtree", "Rounded"], ["system", "Device font"], ["serif", "Bookish"], ["clear", "Easy to read"], ["mono", "Typewriter"]] as const;
const ROLES = [["friend", "Friend"], ["coach", "Coach"], ["listener", "Listener"], ["study", "Study buddy"], ["creative", "Creative partner"]] as const;

const MENU: Array<[MenuItem, string]> = [["memories", "Memories"], ["knowledge", "Knowledge map"], ["mood", "Mood journal"], ["checkIn", "Daily check-in"], ["connection", "Connection"], ["games", "Games and co-watch"]];

function saveFile(data: unknown, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  link.download = `${name}-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** Shrinks a photo to screen size, lowering the quality until it is small enough to upload. */
async function wallpaperPicture(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d")!;
  // JPEG has no transparency; without this, clear areas would turn black.
  context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [.82, .6, .4]) { const image = canvas.toDataURL("image/jpeg", quality); if (image.length < 1_900_000) return image; }
  throw new Error("too large");
}

/** Crops to a square and shrinks, so any photo becomes a small file before it is uploaded. */
async function squarePicture(file: File) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 320;
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 320, 320);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", .85);
}

export function MayaSettings({ tab: firstTab = "look", settings, ai, theme, voiceStyle, voices, photo, email, onChange, onAi, onTheme, onVoicePicker, onTryVoice, onConnection, onMemories, onMood, onCheckIn, onKnowledge, onLearnPast, onChatCleared, onReplace, onSignOut, onClose }: {
  tab?: SettingsTab; settings: Settings; ai: AiConnection; theme: ThemeName; voiceStyle: number; voices: SpeechSynthesisVoice[]; photo?: string | null; email?: string | null;
  onChange: (patch: SettingsPatch) => void; onAi: (connection: AiConnection) => void; onTheme: (theme: ThemeName) => void; onVoicePicker: () => void; onTryVoice: () => void;
  onConnection: () => void; onMemories: () => void; onMood: () => void; onCheckIn: () => void; onKnowledge: () => void; onLearnPast: () => Promise<number>; onChatCleared: () => void; onReplace: (settings: Settings) => void; onSignOut: () => void; onClose: () => void;
}) {
  const [tab, setTab] = useState(firstTab);
  const { appearance } = useAppearance();
  const utils = trpc.useUtils();
  const portrait = trpc.maya.setPortrait.useMutation();
  const clearChat = trpc.maya.clearChat.useMutation();
  const forget = trpc.maya.forgetEverything.useMutation();
  const download = trpc.maya.exportData.useMutation();
  const wallpaper = trpc.maya.setWallpaper.useMutation();
  const replace = trpc.maya.replaceSettings.useMutation();
  const [reading, setReading] = useState(false);
  const wallpaperRef = useRef<HTMLInputElement>(null);
  const settingsFileRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const { companion, look, chat, voice, games } = settings;
  // The Undo button outlives this render, and even this dialog.
  const latestChange = useRef(onChange);
  latestChange.current = onChange;
  const changeWithUndo = (patch: SettingsPatch, back: SettingsPatch, message: string) => { onChange(patch); toast.success(message, { action: { label: "Undo", onClick: () => latestChange.current(back) } }); };
  const switchCharacter = (character: Character) => changeWithUndo({ companion: character }, { companion: toCharacter(companion) }, `${character.name} is here.`);
  const savedCharacter = settings.characters.find((entry) => entry.name === companion.name);
  const saveCharacter = () => { const current = toCharacter(companion); onChange({ characters: savedCharacter ? settings.characters.map((entry) => entry === savedCharacter ? current : entry) : [...settings.characters, current] }); };
  const isPreset = (entry: LookPreset) => matchesLook(look, entry.look) && (entry.look.accent !== null || theme === "violet");
  const choosePreset = (entry: LookPreset) => {
    const before = Object.fromEntries(Object.keys(entry.look).map((key) => [key, look[key as keyof Settings["look"]]]));
    if (entry.look.accent === null) onTheme("violet");
    onChange({ look: entry.look });
    toast.success(`${entry.label} is on.`, { action: { label: "Undo", onClick: () => { onTheme(theme); latestChange.current({ look: before }); } } });
  };
  const fail = (error: { message: string }) => toast.error(error.message || "That could not be saved.");
  useEffect(() => { navRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "center" }); }, [tab]);

  const choosePicture = async (file?: File) => {
    if (!file) return;
    let image: string;
    try { image = await squarePicture(file); } catch { toast.error("That picture could not be opened. Try a JPG or PNG."); return; }
    portrait.mutate({ image }, { onSuccess: () => void utils.maya.bootstrap.invalidate(), onError: fail });
  };
  const chooseWallpaper = async (file?: File) => {
    if (!file) return;
    let image: string;
    try { image = await wallpaperPicture(file); } catch { toast.error("That picture could not be opened. Try a JPG or PNG."); return; }
    wallpaper.mutate({ image }, { onSuccess: onReplace, onError: fail });
  };
  const loadSettings = async (file?: File) => {
    if (!file) return;
    let data: { settings?: unknown; theme?: unknown } | null = null;
    try { data = JSON.parse(await file.text()); } catch { /* answered below */ }
    if (!data?.settings || typeof data.settings !== "object") { toast.error("That is not a settings file from Maya."); return; }
    const saved = THEMES.find((entry) => entry.theme === data.theme);
    replace.mutate({ settings: data.settings }, { onSuccess: (next) => { onReplace(next); if (saved) onTheme(saved.theme); toast.success("Your settings are back."); }, onError: fail });
  };
  const exportData = () => download.mutate(undefined, { onSuccess: (data) => saveFile(data, "maya-data"), onError: fail });
  const learnPast = async () => {
    setReading(true);
    try { const added = await onLearnPast(); toast.success(added ? `${companion.name} connected ${added} new fact${added === 1 ? "" : "s"}.` : "Nothing new to add from your past chats."); } catch (error) { fail(error as Error); } finally { setReading(false); }
  };

  return <MayaDialog title="Settings" closeLabel="Close settings" className="maya-modal maya-settings" onClose={onClose}>
    <nav ref={navRef} aria-label="Settings sections">{TABS.map(([key, label, Icon]) => <button key={key} aria-current={tab === key} onClick={() => setTab(key)}><Icon size={17}/>{label}</button>)}</nav>
    <div className="maya-settings-body" key={tab}>
      {tab === "look" && <>
        <Choice title="Appearance" value={appearance} options={[["system", "Automatic"], ["light", "Light"], ["dark", "Dark"], ["time", "By time"]] as const satisfies ReadonlyArray<readonly [Appearance, string]>} onChange={setAppearance} hint={appearance === "time" ? "Dark from 7 in the evening until 7 in the morning." : undefined}/>
        <Choice title="Dark mode" value={look.dark} options={[["soft", "Soft grey"], ["black", "Black"]]} hint="Black saves battery on many phones." onChange={(dark) => onChange({ look: { dark } })}/>
        <Section title="Ready-made looks"><div className="maya-chips" role="group" aria-label="Ready-made looks">{LOOK_PRESETS.map((entry) => { const selected = isPreset(entry); return <button key={entry.label} aria-pressed={selected} onClick={() => { if (!selected) choosePreset(entry); }}><i style={{ background: entry.look.accent ?? "#b4235a" }}/>{entry.label}</button>; })}</div></Section>
        <Section title="Colour"><div className="maya-theme-swatches">{THEMES.map((entry) => { const selected = !look.accent && theme === entry.theme; return <button key={entry.theme} className={`theme-${entry.theme} ${selected ? "selected" : ""}`} onClick={() => { if (look.accent) onChange({ look: { accent: null } }); onTheme(entry.theme); }} aria-label={`${entry.label} theme`} aria-pressed={selected}><i/>{entry.label}</button>; })}{MORE_COLOURS.map(([hex, label]) => <button key={hex} className={look.accent === hex ? "selected" : ""} onClick={() => onChange({ look: { accent: hex } })} aria-label={`${label} theme`} aria-pressed={look.accent === hex}><i style={{ background: hex }}/>{label}</button>)}<OwnColour value={look.accent} selected={Boolean(look.accent) && !MORE_COLOURS.some(([hex]) => hex === look.accent)} onSave={(accent) => onChange({ look: { accent } })}/></div></Section>
        <BubbleColour title="Your messages" usual="var(--fill)" value={look.userBubble} onSave={(userBubble) => onChange({ look: { userBubble } })}/>
        <BubbleColour title={`${companion.name}’s messages`} usual="var(--hover)" value={look.mayaBubble} onSave={(mayaBubble) => onChange({ look: { mayaBubble } })}/>
        <Section title="Font"><div className="maya-chips" role="group" aria-label="Font">{FONTS.map(([value, label]) => <button key={value} data-font-sample={value} aria-pressed={look.font === value} onClick={() => onChange({ look: { font: value } })}>{label}</button>)}</div></Section>
        <Choice title="Text size" value={look.textSize} options={[["small", "Small"], ["normal", "Normal"], ["large", "Large"], ["largest", "Largest"]]} onChange={(textSize) => onChange({ look: { textSize } })}/>
        <Choice title="Line spacing" value={look.lines} options={[["tight", "Tight"], ["normal", "Normal"], ["airy", "Airy"]]} onChange={(lines) => onChange({ look: { lines } })}/>
        <Choice title="Message shape" value={look.bubbles} options={[["round", "Round"], ["soft", "Soft"], ["square", "Square"]]} onChange={(bubbles) => onChange({ look: { bubbles } })}/>
        <Choice title="Chat background" value={look.background} options={[["plain", "Plain"], ["tint", "Tinted"], ["dots", "Dots"]]} onChange={(background) => onChange({ look: { background } })}/>
        <Section title="Chat wallpaper"><div className="maya-field-row"><button className="maya-text-button" disabled={wallpaper.isPending} onClick={() => wallpaperRef.current?.click()}><ImagePlus size={16}/>{wallpaper.isPending ? "Saving…" : look.wallpaper ? "Choose another photo" : "Choose a photo"}</button>{look.wallpaper && <button className="maya-text-button" disabled={wallpaper.isPending} onClick={() => wallpaper.mutate({ image: null }, { onSuccess: onReplace, onError: fail })}>Remove it</button>}</div><input ref={wallpaperRef} type="file" accept="image/*" hidden aria-label="Chat wallpaper" onChange={(event) => { void chooseWallpaper(event.target.files?.[0]); event.target.value = ""; }}/></Section>
        {look.wallpaper && <Choice title="Wallpaper strength" value={look.photo} options={[["faint", "Faint"], ["normal", "Normal"], ["clear", "Clear"]]} onChange={(photo) => onChange({ look: { photo } })}/>}
        <Choice title="Picture shape" value={look.avatar} options={[["round", "Round"], ["soft", "Soft"], ["square", "Square"]]} onChange={(avatar) => onChange({ look: { avatar } })}/>
        <Choice title="Chat width" value={look.width} options={[["normal", "Normal"], ["wide", "Wide"]]} onChange={(width) => onChange({ look: { width } })}/>
        <Choice title="Spacing" value={look.density} options={[["cosy", "Cosy"], ["compact", "Compact"]]} onChange={(density) => onChange({ look: { density } })}/>
        <div className="maya-wide-only"><Choice title="Side menu position" value={look.menuSide} options={[["left", "Left"], ["right", "Right"]]} onChange={(menuSide) => onChange({ look: { menuSide } })}/></div>
        {look.motion !== "less" && <Choice title="New messages" value={look.arrive} options={[["rise", "Slide up"], ["pop", "Pop"], ["still", "Just appear"]]} onChange={(arrive) => onChange({ look: { arrive } })}/>}
        <Toggle label="Less movement" hint="Turns off animations." on={look.motion === "less"} onChange={(on) => onChange({ look: { motion: on ? "less" : "auto" } })}/>
      </>}

      {tab === "companion" && <>
        <Section title="Saved personalities" hint="Keep several and switch between them. The picture and what you wrote about yourself stay the same.">
          {settings.characters.length > 0 && <ul className="maya-characters">{settings.characters.map((entry) => { const inUse = isCharacterInUse(entry, companion); return <li key={entry.name}><button className="maya-setting-row" aria-pressed={inUse} onClick={() => { if (!inUse) switchCharacter(entry); }}><span>{entry.name}</span><small>{inUse ? "In use" : ROLES.find(([value]) => value === entry.role)![1]}</small></button><button className="maya-icon-button" aria-label={`Remove ${entry.name}`} onClick={() => changeWithUndo({ characters: settings.characters.filter((other) => other !== entry) }, { characters: settings.characters }, `${entry.name} is removed.`)}><X size={17}/></button></li>; })}</ul>}
          {!(savedCharacter && isCharacterInUse(savedCharacter, companion)) && (savedCharacter || settings.characters.length < MAX_CHARACTERS) && <button className="maya-text-button" onClick={saveCharacter}><Save size={16}/>{savedCharacter ? `Update ${companion.name}` : `Save ${companion.name}`}</button>}
        </Section>
        <TextField title="Your companion’s name" value={companion.name} max={24} onSave={(name) => onChange({ companion: { name: name || "Maya" } })}/>
        <Choice title="Pronouns" value={companion.pronouns} options={[["she", "She"], ["he", "He"], ["they", "They"]]} onChange={(pronouns) => onChange({ companion: { pronouns } })}/>
        <Section title="Picture"><div className="maya-field-row"><button className="maya-text-button" disabled={portrait.isPending} onClick={() => fileRef.current?.click()}><ImagePlus size={16}/>{portrait.isPending ? "Saving…" : "Choose a picture"}</button>{photo && <button className="maya-text-button" disabled={portrait.isPending} onClick={() => portrait.mutate({ image: null }, { onSuccess: () => void utils.maya.bootstrap.invalidate(), onError: fail })}>Use the original</button>}</div><input ref={fileRef} type="file" accept="image/*" hidden aria-label="Companion picture" onChange={(event) => { void choosePicture(event.target.files?.[0]); event.target.value = ""; }}/></Section>
        <TextField title={`What should ${companion.name} call you?`} value={companion.callMe} max={24} placeholder="A name or nickname" onSave={(callMe) => onChange({ companion: { callMe } })}/>
        <TextField long title="About you" value={companion.aboutMe} max={800} placeholder="I’m a night owl, I study design, and I overthink everything." onSave={(aboutMe) => onChange({ companion: { aboutMe } })}/>
        <TextField long title={`How ${companion.name} should be`} value={companion.style} max={800} placeholder="Tease me a little, and tell me honestly when I’m being silly." onSave={(style) => onChange({ companion: { style } })}/>
        <TextField long title="What you like to talk about" value={companion.interests} max={300} placeholder="Cricket, old Hindi songs, street food" onSave={(interests) => onChange({ companion: { interests } })}/>
        <TextField long title={`What ${companion.name} should not bring up`} value={companion.avoid} max={300} placeholder="My ex, exam results" onSave={(avoid) => onChange({ companion: { avoid } })}/>
        <Section title={`${companion.name} is my…`}><div className="maya-chips" role="group" aria-label="Role">{ROLES.map(([value, label]) => <button key={value} aria-pressed={companion.role === value} onClick={() => onChange({ companion: { role: value } })}>{label}</button>)}</div></Section>
        <Choice title="Humour" value={companion.humour} options={[["low", "Serious"], ["normal", "Balanced"], ["high", "Playful"]]} onChange={(humour) => onChange({ companion: { humour } })}/>
        <Choice title="Honesty" value={companion.honesty} options={[["gentle", "Gentle"], ["normal", "Balanced"], ["blunt", "Blunt"]]} onChange={(honesty) => onChange({ companion: { honesty } })}/>
        <Choice title="Manners" value={companion.formality} options={[["casual", "Casual"], ["normal", "Balanced"], ["polite", "Polite"]]} onChange={(formality) => onChange({ companion: { formality } })}/>
        <Choice title="Questions" value={companion.questions} options={[["few", "Few"], ["normal", "Some"], ["many", "Many"]]} onChange={(questions) => onChange({ companion: { questions } })}/>
        <Section title="Tone"><button className="maya-setting-row" onClick={onConnection}><MessageCircleHeart size={17}/><span>Conversation tone and little wins</span><ChevronRight size={16}/></button></Section>
        <Choice title="Reply length" value={companion.length} options={[["short", "Short"], ["balanced", "Balanced"], ["detailed", "Detailed"]]} onChange={(length) => onChange({ companion: { length } })}/>
        <Choice title="Language" value={companion.language} options={[["auto", "Match me"], ["english", "English"], ["hinglish", "Hinglish"], ["hindi", "हिन्दी"]]} onChange={(language) => onChange({ companion: { language } })}/>
        {companion.language !== "english" && <Choice title={`In Hindi, ${companion.name} calls you`} value={companion.hindiYou} options={[["auto", "Match me"], ["tu", "Tu"], ["tum", "Tum"], ["aap", "Aap"]]} onChange={(hindiYou) => onChange({ companion: { hindiYou } })}/>}
        <Choice title="Emojis in replies" value={companion.emoji} options={[["none", "None"], ["some", "Some"], ["lots", "Lots"]]} onChange={(emoji) => onChange({ companion: { emoji } })}/>
        <Choice title="Reactions to your messages" value={companion.reactions} options={FREQUENCY} onChange={(reactions) => onChange({ companion: { reactions } })}/>
        <Choice title="GIFs and stickers" value={companion.pictures} options={FREQUENCY} onChange={(pictures) => onChange({ companion: { pictures } })}/>
      </>}

      {tab === "chat" && <>
        <Section title={`${companion.name}’s voice`}><button className="maya-setting-row" onClick={onVoicePicker} aria-haspopup="dialog"><Volume2 size={17}/><span>{MAYA_VOICE_STYLES[voiceStyle].name}</span><ChevronRight size={16}/></button></Section>
        {voices.length > 0 && <div className="maya-settings-section"><label htmlFor="maya-voice-uri">Speaker</label><select id="maya-voice-uri" value={voices.some((entry) => entry.voiceURI === voice.uri) ? voice.uri! : ""} onChange={(event) => onChange({ voice: { uri: event.target.value || null } })}><option value="">Chosen by the voice style</option>{voices.map((entry) => <option key={entry.voiceURI} value={entry.voiceURI}>{entry.name} ({entry.lang})</option>)}</select><p>These come from your browser, so each device has its own list.</p></div>}
        <Slider title="Speaking speed" value={voice.speed} min={.6} max={1.6} describe={(value) => `${value.toFixed(2)}×`} onSave={(speed) => onChange({ voice: { speed } })}/>
        <Slider title="Pitch" value={voice.pitch} min={.6} max={1.6} describe={(value) => `${value.toFixed(2)}×`} onSave={(pitch) => onChange({ voice: { pitch } })}/>
        <button className="maya-text-button" onClick={onTryVoice}><Volume2 size={16}/>Hear it</button>
        <Choice title="Language you speak in calls" value={voice.listenIn} options={[["en-IN", "English (India)"], ["hi-IN", "Hindi"], ["en-US", "English (US)"], ["en-GB", "English (UK)"]]} onChange={(listenIn) => onChange({ voice: { listenIn } })}/>
        <Toggle label="Read every reply aloud" on={voice.readAloud} onChange={(readAloud) => onChange({ voice: { readAloud } })}/>
        <Toggle label="Hands-free calls" hint={`${companion.name} listens again after each reply, so you only tap once.`} on={voice.handsFree} onChange={(handsFree) => onChange({ voice: { handsFree } })}/>
        <Toggle label="Enter sends the message" hint="On a keyboard. When off, Ctrl + Enter sends." on={chat.enterSends} onChange={(enterSends) => onChange({ chat: { enterSends } })}/>
        <Toggle label="Show message times" on={chat.showTimes} onChange={(showTimes) => onChange({ chat: { showTimes } })}/>
        {chat.showTimes && <Choice title="Clock" value={chat.clock} options={[["auto", "Automatic"], ["12", "12-hour"], ["24", "24-hour"]]} onChange={(clock) => onChange({ chat: { clock } })}/>}
        <Toggle label="Show Listen under replies" on={chat.showListen} onChange={(showListen) => onChange({ chat: { showListen } })}/>
        <Toggle label="Sound when a reply arrives" on={chat.sound} onChange={(sound) => { if (sound) playReplySound(chat.tone, chat.volume); onChange({ chat: { sound } }); }}/>
        {chat.sound && <Choice title="Reply sound" value={chat.tone} options={[["chime", "Chime"], ["drop", "Drop"], ["knock", "Knock"]]} onChange={(tone) => { playReplySound(tone, chat.volume); onChange({ chat: { tone } }); }}/>}
        {(chat.sound || games.sound) && <Choice title="Volume of sounds" value={chat.volume} options={[["quiet", "Quiet"], ["normal", "Normal"], ["loud", "Loud"]]} onChange={(volume) => { playReplySound(chat.tone, volume); onChange({ chat: { volume } }); }}/>}
        <Choice title="Replies appear" value={chat.replies} options={[["live", "Word by word"], ["whole", "All at once"]]} onChange={(replies) => onChange({ chat: { replies } })}/>
        <Toggle label="Hide the chat when I look away" hint="Blurs it while you use another window or tab." on={chat.hideAway} onChange={(hideAway) => onChange({ chat: { hideAway } })}/>
        <TextField long title="Quick replies" hint="Buttons above the message box. One per line, up to six." value={chat.quickReplies.join("\n")} max={500} placeholder={"Good morning!\nHow was your day?"} onSave={(text) => onChange({ chat: { quickReplies: parseLines(text, 80, 6) } })}/>
        <TextField title="Your reactions" hint="Up to ten emojis to react with. Leave it empty for the usual ones." value={chat.reactions.join(" ")} max={120} placeholder={MAYA_REACTIONS.join(" ")} onSave={(text) => { const reactions = parseReactions(text); if (text && !reactions.length) toast.error("Use emojis only."); else onChange({ chat: { reactions } }); }}/>
        <TextField title="Greeting" hint="Shown in an empty chat." value={chat.greeting} max={120} placeholder="What’s going on?" onSave={(greeting) => onChange({ chat: { greeting } })}/>
        <TextField long title="Chat starters" hint="Shown in an empty chat. One per line, up to six." value={(chat.starters.length ? chat.starters : DEFAULT_STARTERS).join("\n")} max={500} onSave={(text) => { const starters = parseLines(text, 80, 6); onChange({ chat: { starters: starters.join("\n") === DEFAULT_STARTERS.join("\n") ? [] : starters } }); }}/>
        <div className="maya-wide-only"><Section title="Side menu" hint="Tap to hide or show."><div className="maya-chips" role="group" aria-label="Side menu">{MENU.map(([key, label]) => { const hidden = chat.hiddenMenu.includes(key); return <button key={key} aria-pressed={!hidden} onClick={() => onChange({ chat: { hiddenMenu: hidden ? chat.hiddenMenu.filter((entry) => entry !== key) : [...chat.hiddenMenu, key] } })}>{label}</button>; })}</div></Section>
        <Toggle label="Show the last message in the side menu" on={chat.showPreview} onChange={(showPreview) => onChange({ chat: { showPreview } })}/></div>
      </>}

      {tab === "games" && <>
        <Choice title={`How well ${companion.name} plays games`} value={games.level} options={[["relaxed", "Relaxed"], ["even", "Even"], ["sharp", "Sharp"]]} onChange={(level) => onChange({ games: { level } })}/>
        <Choice title={`How fast ${companion.name} plays`} value={games.pace} options={[["quick", "Quick"], ["normal", "Normal"], ["slow", "Slow"]]} onChange={(pace) => onChange({ games: { pace } })}/>
        <Choice title="Board colours" hint="For chess, checkers, Reversi, connect four, five in a row and Mancala." value={look.board} options={[["rose", "Rose"], ["wood", "Wood"], ["stone", "Stone"]]} onChange={(board) => onChange({ look: { board } })}/>
        <Choice title="Disc colours" hint={`Your discs, then ${companion.name}’s.`} value={look.pieces} options={[["gold", "Gold and plum"], ["coral", "Coral and charcoal"], ["ivory", "Ivory and black"]]} onChange={(pieces) => onChange({ look: { pieces } })}/>
        <Choice title="Who starts" hint="From the next game on. In chess, Ludo, snakes and ladders, connect four, XO and Battleship you always start." value={games.first} options={[["you", "Me"], ["maya", companion.name], ["turns", "Take turns"]]} onChange={(first) => onChange({ games: { first } })}/>
        <Toggle label="Show where I can move" on={games.showMoves} onChange={(showMoves) => onChange({ games: { showMoves } })}/>
        <Toggle label="Sound when a game ends" on={games.sound} onChange={(sound) => { if (sound) playWinSound(true, chat.volume); onChange({ games: { sound } }); }}/>
        <Toggle label="Celebrate when someone wins" on={games.celebrate} onChange={(celebrate) => onChange({ games: { celebrate } })}/>
        <Section title="Games in the list" hint="Tap to hide or show. At least one stays.">{GAME_GROUPS.map(([title, list]) => <div key={title} className="maya-chips" role="group" aria-label={`Games in the list: ${title}`}>{list.map(([key, label]) => { const shown = !games.hidden.includes(key); const only = shown && visibleGames([...games.hidden, key]) === GAME_GROUPS; return <button key={key} aria-pressed={shown} disabled={only} onClick={() => onChange({ games: { hidden: shown ? [...games.hidden, key] : games.hidden.filter((entry) => entry !== key) } })}>{label}</button>; })}</div>)}</Section>
      </>}

      {tab === "ai" && <AiSettings saved={ai} onSaved={onAi}/>}

      {tab === "data" && <>
        <Toggle label={`Let ${companion.name} learn about you`} hint={`${companion.name} remembers the people, places and things you mention, and how they connect.`} on={settings.learn} onChange={(learn) => onChange({ learn })}/>
        <Choice title={`How much of the chat ${companion.name} reads again`} hint="Before each reply. More helps with long conversations and uses more of the AI model’s allowance." value={chat.recall} options={[["short", "Little"], ["normal", "Normal"], ["long", "Much"]]} onChange={(recall) => onChange({ chat: { recall } })}/>
        <Section title={`What ${companion.name} knows`}><button className="maya-setting-row" onClick={onKnowledge}><Waves size={17}/><span>Knowledge map</span><ChevronRight size={16}/></button><button className="maya-setting-row" onClick={onMemories}><Heart size={17}/><span>Memories</span><ChevronRight size={16}/></button><button className="maya-setting-row" disabled={reading || !settings.learn} onClick={() => void learnPast()}><Sparkles size={17}/><span>{reading ? "Reading your past chats…" : "Learn from past chats"}</span></button></Section>
        <Section title="Your data" hint="A file with your chats, memories, journal, games and settings. API keys are left out."><button className="maya-setting-row" disabled={download.isPending} onClick={exportData}><Database size={17}/><span>{download.isPending ? "Preparing…" : "Download my data"}</span></button></Section>
        <Section title="Your settings" hint="Move your settings to another account, or keep a copy. The wallpaper, picture and AI model are not in the file."><button className="maya-setting-row" onClick={() => saveFile({ settings: { ...settings, look: { ...look, wallpaper: null } }, theme }, "maya-settings")}><Save size={17}/><span>Save settings to a file</span></button><button className="maya-setting-row" disabled={replace.isPending} onClick={() => settingsFileRef.current?.click()}><FolderOpen size={17}/><span>Load settings from a file</span></button><input ref={settingsFileRef} type="file" accept="application/json,.json" hidden aria-label="Settings file" onChange={(event) => { void loadSettings(event.target.files?.[0]); event.target.value = ""; }}/></Section>
        <Section title="Start over"><DangerButton label="Reset all settings" confirm="This puts every setting back to how it started and removes saved personalities. Your picture, AI model, chats and memories stay." busy={replace.isPending} onConfirm={() => replace.mutate({ settings: null }, { onSuccess: (next) => { onReplace(next); onTheme("violet"); setAppearance("system"); toast.success("Settings are back to the start."); }, onError: fail })}/><DangerButton label="Clear chat history" confirm="This deletes every message for good. Memories stay." busy={clearChat.isPending} onConfirm={() => clearChat.mutate(undefined, { onSuccess: () => { onChatCleared(); toast.success("Your chat is empty."); }, onError: fail })}/><DangerButton label="Forget everything about me" confirm="This deletes the knowledge map, memories, mood journal and check-ins for good. Messages stay." busy={forget.isPending} onConfirm={() => forget.mutate(undefined, { onSuccess: () => { void utils.maya.invalidate(); toast.success(`${companion.name} has forgotten it all.`); }, onError: fail })}/></Section>
      </>}

      {tab === "account" && <>
        <div className="maya-mobile-only"><Section title="Your space"><button className="maya-setting-row" onClick={onMemories}><Heart size={17}/><span>Memories</span><ChevronRight size={16}/></button><button className="maya-setting-row" onClick={onMood}><Waves size={17}/><span>Mood journal</span><ChevronRight size={16}/></button><button className="maya-setting-row" onClick={onCheckIn}><Lightbulb size={17}/><span>Daily check-in</span><ChevronRight size={16}/></button></Section></div>
        <Section title="Privacy"><p>Your chats, memories, journal and settings belong to your account alone. To answer you, messages go to the AI chosen under AI model.</p></Section>
        <Section title="Account"><button className="maya-setting-row" onClick={onSignOut}><LogOut size={17}/><span>Sign out{email ? ` of ${email}` : ""}</span><ChevronRight size={16}/></button></Section>
      </>}
    </div>
  </MayaDialog>;
}

/** One message colour, or none to follow the theme. The text on it turns black or white to stay readable. */
function BubbleColour({ title, usual, value, onSave }: { title: string; usual: string; value: string | null; onSave: (hex: string | null) => void }) {
  return <Section title={title}><div className="maya-theme-swatches maya-bubble-colours"><button className={value ? "" : "selected"} aria-pressed={!value} aria-label={`${title}: same as theme`} onClick={() => onSave(null)}><i style={{ background: usual }}/>Same as theme</button><OwnColour label={`${title}: own colour`} value={value} selected={Boolean(value)} onSave={onSave}/></div></Section>;
}

function OwnColour({ label = "Your own colour", value, selected, onSave }: { label?: string; value: string | null; selected: boolean; onSave: (hex: string) => void }) {
  const [draft, setDraft] = useState(value ?? "#b4235a");
  useEffect(() => { if (value) setDraft(value); }, [value]);
  // The picker reports every shade it passes over, so wait until it settles.
  useEffect(() => { if (draft === (value ?? "#b4235a")) return; const timer = setTimeout(() => onSave(draft), 350); return () => clearTimeout(timer); }, [draft]);
  return <label className={selected ? "selected" : ""}><i style={selected ? { background: draft } : undefined}/>Your own<input type="color" aria-label={label} value={draft} onChange={(event) => setDraft(event.target.value)}/></label>;
}
