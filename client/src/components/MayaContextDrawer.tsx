import { Heart, Lightbulb, Plus, Share2, Trash2, Waves } from "lucide-react";
import React, { useState } from "react";

type DrawerMemory = { id: number; detail: string; category: string };
type DrawerMood = { id: number; checkInId?: number | null; mayaEmotion?: string | null; userMood?: string | null; createdAt?: Date | string };
type DrawerSession = { id: number; checkInDate: string };

function shortTime(value?: Date | string) {
  if (!value) return "now";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "now" : date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function MayaContextDrawer({ panel, memories, memoryStatus = "ready", moodEntries, sessions, onDailyCheckIn, name = "Maya", onKnowledge, onAdd, onForget }: {
  panel: "memories" | "mood";
  memories: DrawerMemory[];
  memoryStatus?: "loading" | "error" | "ready";
  moodEntries: DrawerMood[];
  sessions: DrawerSession[];
  onDailyCheckIn: () => void;
  name?: string;
  onKnowledge?: () => void;
  onAdd?: (detail: string) => Promise<void>;
  onForget?: (id: number) => void;
}) {
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (note.trim().length < 3 || !onAdd) return;
    try { await onAdd(note.trim()); setNote(""); setProblem(""); } catch (error) { setProblem(error instanceof Error ? error.message : "That could not be saved."); }
  };
  if (panel === "memories") {
    return <><div className="maya-drawer-heading"><Heart size={18}/><div><h2>What {name} remembers</h2><p>Details stay private to your account and help your conversations feel continuous.</p></div></div>{onAdd && <form className="maya-field-row maya-memory-form" onSubmit={(event) => void add(event)}><input type="text" value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder="Something to remember" aria-label="Something to remember"/><button className="maya-text-button" disabled={note.trim().length < 3}><Plus size={16}/>Add</button></form>}{problem && <p className="maya-settings-status bad" role="alert">{problem}</p>}{onKnowledge && <button className="maya-setting-row" onClick={onKnowledge}><Share2 size={17}/><span>Open the knowledge map</span></button>}<div className="maya-drawer-list">{memories.length ? memories.map((memory) => <div className="maya-memory-card" key={memory.id}><Heart size={14}/><span>{memory.detail}</span>{onForget && <button className="maya-icon-button" onClick={() => onForget(memory.id)} aria-label={`Forget: ${memory.detail}`} title="Forget this"><Trash2 size={16}/></button>}</div>) : <div className="maya-empty-card">{memoryStatus === "loading" ? "Gathering your memories…" : memoryStatus === "error" ? "Your memories could not be loaded. Please try again." : "Share the little things that matter to you."}</div>}</div></>;
  }

  return <><div className="maya-drawer-heading"><Waves size={18}/><div><h2>Your mood journal</h2><p>A private check-in rhythm — not a diagnosis.</p></div></div><button className="maya-journal-checkin" onClick={onDailyCheckIn}><Lightbulb size={15}/> Open today’s check-in</button><div className="maya-mood-list">{sessions.length ? sessions.map((session) => { const sessionEntries = moodEntries.filter((entry) => entry.checkInId === session.id); return <div key={session.id} className="maya-mood-session"><small>{new Date(`${session.checkInDate}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · check-in</small>{sessionEntries.length ? sessionEntries.map((entry) => <div key={entry.id} className="maya-mood-row"><span className={`maya-mood-dot maya-mood-${entry.mayaEmotion || "calm"}`} /><span>{entry.userMood}</span><small>{shortTime(entry.createdAt)}</small></div>) : <p>Your thoughts from this check-in will appear here.</p>}</div>; }) : <div className="maya-empty-card">Open a check-in to begin your private journal.</div>}</div></>;
}
