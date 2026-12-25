import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** Closing Settings removes a field without a blur event, so save whatever is still unsaved then too. */
function useSaveOnClose(save: () => void) {
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => () => latest.current(), []);
}

export function Section({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) {
  return <div className="maya-settings-section"><span>{title}</span>{children}{hint && <p>{hint}</p>}</div>;
}

export function Choice<T extends string>({ title, hint, value, options, onChange }: { title: string; hint?: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange: (value: T) => void }) {
  return <Section title={title} hint={hint}><div className="maya-segmented" role="group" aria-label={title}>{options.map(([key, label]) => <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{label}</button>)}</div></Section>;
}

export function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" className="maya-toggle" role="switch" aria-checked={on} onClick={() => onChange(!on)}><span><strong>{label}</strong>{hint && <small>{hint}</small>}</span><i aria-hidden="true"/></button>;
}

/** Saves when the user leaves the field, so nothing is sent on every key press. */
export function TextField({ title, hint, value, onSave, placeholder, max, long = false }: { title: string; hint?: string; value: string; onSave: (value: string) => void; placeholder?: string; max: number; long?: boolean }) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const save = () => { if (draft.trim() !== value) onSave(draft.trim()); };
  useSaveOnClose(save);
  const shared = { id, value: draft, maxLength: max, placeholder, onBlur: save };
  return <div className="maya-settings-section"><label htmlFor={id}>{title}</label>{long
    ? <textarea {...shared} rows={3} onChange={(event) => setDraft(event.target.value)}/>
    : <input {...shared} type="text" onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}/>}{hint && <p>{hint}</p>}</div>;
}

export function Slider({ title, value, min, max, step = .05, describe, onSave }: { title: string; value: number; min: number; max: number; step?: number; describe: (value: number) => string; onSave: (value: number) => void }) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const save = () => { if (draft !== value) onSave(draft); };
  useSaveOnClose(save);
  return <div className="maya-settings-section maya-slider"><label htmlFor={id}>{title}<output>{describe(draft)}</output></label><input id={id} type="range" min={min} max={max} step={step} value={draft} onChange={(event) => setDraft(Number(event.target.value))} onPointerUp={save} onKeyUp={save} onBlur={save}/></div>;
}

/** Asks once more before anything that cannot be undone. */
export function DangerButton({ label, confirm, busy, onConfirm }: { label: string; confirm: string; busy: boolean; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button className="maya-setting-row danger" disabled={busy} onClick={() => setAsking(true)}><span>{label}</span></button>;
  return <div className="maya-confirm" role="group" aria-label={label}><p role="alert">{confirm}</p><div><button className="maya-text-button" autoFocus onClick={() => setAsking(false)}>Keep it</button><button className="maya-danger-button" onClick={() => { setAsking(false); onConfirm(); }}>{label}</button></div></div>;
}
