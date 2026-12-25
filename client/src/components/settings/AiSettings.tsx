import { Cloud, Laptop, Loader2, Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useMayaName } from "@/lib/mayaName";
import { askDeviceModel, isPrivateAddress, listDeviceModels, siteIsLocal } from "@/lib/mayaDeviceAi";
import { AI_PROVIDERS, type AiConnection } from "@shared/mayaSettings";
import { Section, Slider, Toggle } from "./controls";

type Place = "built-in" | "service" | "device";
const placeOf = (connection: AiConnection): Place => connection.mode === "built-in" ? "built-in" : connection.mode === "device" || isPrivateAddress(connection.baseUrl) ? "device" : "service";

export function AiSettings({ saved, onSaved }: { saved: AiConnection; onSaved: (connection: AiConnection) => void }) {
  const name = useMayaName();
  const [draft, setDraft] = useState(saved);
  const [place, setPlace] = useState<Place>(() => placeOf(saved));
  // Undefined keeps the saved key. The saved key itself never comes back to the browser.
  const [key, setKey] = useState<string>();
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState<{ good: boolean; text: string } | null>(null);
  const [working, setWorking] = useState<"" | "models" | "test" | "save">("");
  const utils = trpc.useUtils();
  const save = trpc.maya.saveAi.useMutation();
  const test = trpc.maya.testAi.useMutation();
  const list = trpc.maya.aiModels.useMutation();
  const id = useId();
  const provider = AI_PROVIDERS.find((entry) => entry.id === draft.provider);
  const sameService = draft.baseUrl === saved.baseUrl;
  const mode = place === "built-in" ? "built-in" as const : place === "device" && !siteIsLocal() ? "device" as const : "server" as const;
  const change = (patch: Partial<AiConnection>) => { setDraft((current) => ({ ...current, ...patch })); setStatus(null); };
  const input = () => { const { hasKey: _hasKey, ...connection } = draft; return { ...connection, mode, ...(key === undefined ? {} : { key: key.trim() || null }) }; };

  const run = async (kind: typeof working, action: () => Promise<string>) => {
    setWorking(kind); setStatus(null);
    try { setStatus({ good: true, text: await action() }); } catch (error) { setStatus({ good: false, text: error instanceof Error ? error.message : "That did not work. Please try again." }); } finally { setWorking(""); }
  };
  const store = async (connection: ReturnType<typeof input>) => {
    const next = await save.mutateAsync(connection);
    setDraft(next); setKey(undefined); onSaved(next);
    void utils.maya.bootstrap.invalidate();
  };
  const choosePlace = (next: Place) => {
    setPlace(next); setModels([]); setStatus(null);
    if (next === "built-in") { if (saved.mode !== "built-in") void run("save", async () => { await store({ ...input(), mode: "built-in" }); return `${name} is using the built-in AI again.`; }); return; }
    const fits = AI_PROVIDERS.find((entry) => entry.id === draft.provider && entry.local === (next === "device"));
    if (!fits) { const first = AI_PROVIDERS.find((entry) => entry.local === (next === "device"))!; change({ provider: first.id, baseUrl: first.baseUrl, model: "" }); setKey(undefined); }
  };
  const findModels = () => run("models", async () => {
    const found = mode === "device" ? await listDeviceModels(draft) : await list.mutateAsync(input());
    setModels(found);
    if (!draft.model) setDraft((current) => ({ ...current, model: found[0] }));
    return `${found.length} model${found.length === 1 ? "" : "s"} found. Pick one below.`;
  });
  const tryIt = () => run("test", async () => {
    if (!draft.model) throw new Error("Choose or type a model name.");
    const started = Date.now();
    const result = mode === "device" ? { reply: await askDeviceModel(draft, [{ role: "user", content: "Say hello in five words or fewer." }]), milliseconds: Date.now() - started } : await test.mutateAsync(input());
    return `It works. “${result.reply.slice(0, 120)}” (${(result.milliseconds / 1000).toFixed(1)} s)`;
  });

  return <>
    <Section title={`Which AI should ${name} use?`}><div className="maya-ai-places" role="group" aria-label="AI model">{([
      ["built-in", Sparkles, "The built-in AI", "Ready to use. Runs on Groq."],
      ["service", Cloud, "Another AI service", "Use your own account and key."],
      ["device", Laptop, "On my own computer", "Ollama, LM Studio and similar."],
    ] as const).map(([value, Icon, label, hint]) => <button key={value} aria-pressed={place === value} disabled={Boolean(working)} onClick={() => choosePlace(value)}><Icon size={19}/><span><strong>{label}</strong><small>{hint}</small></span></button>)}</div></Section>

    {place !== "built-in" && <form onSubmit={(event) => { event.preventDefault(); void run("save", async () => { await store(input()); return `Saved. ${name} now answers with ${draft.model}.`; }); }}>
      <Section title={place === "device" ? "App" : "Service"}><div className="maya-chips" role="group" aria-label="AI service">{AI_PROVIDERS.filter((entry) => entry.id === "custom" || entry.local === (place === "device")).map((entry) => <button type="button" key={entry.id} aria-pressed={draft.provider === entry.id} onClick={() => { change({ provider: entry.id, baseUrl: entry.baseUrl, model: "" }); setKey(undefined); setModels([]); }}>{entry.label}</button>)}</div></Section>
      <div className="maya-settings-section"><label htmlFor={`${id}-url`}>Address</label><input id={`${id}-url`} type="url" inputMode="url" required maxLength={300} value={draft.baseUrl} onChange={(event) => change({ baseUrl: event.target.value })} placeholder={place === "device" ? "http://localhost:8080/v1" : "https://api.example.com/v1"}/>{draft.provider === "custom" && <p>Any service that is “OpenAI compatible” works.</p>}</div>
      {mode === "server" && <div className="maya-settings-section"><label htmlFor={`${id}-key`}>API key{place === "device" ? " (if it needs one)" : ""}</label><input id={`${id}-key`} type="password" autoComplete="off" maxLength={500} value={key ?? ""} onChange={(event) => { setKey(event.target.value); setStatus(null); }} placeholder={saved.hasKey && sameService ? "Saved. Type to replace it" : "Paste your key"}/><p>Stored encrypted, and never shown again.{saved.hasKey && sameService && key === undefined && <> <button type="button" className="maya-link-button" onClick={() => setKey("")}>Remove saved key</button></>}{key === "" && saved.hasKey && " It will be removed when you save."}</p></div>}
      <div className="maya-settings-section"><label htmlFor={`${id}-model`}>Model</label><div className="maya-field-row"><input id={`${id}-model`} type="text" required maxLength={160} autoCapitalize="none" spellCheck={false} value={draft.model} onChange={(event) => change({ model: event.target.value })} placeholder={place === "device" ? "llama3.2" : "Model name"}/><button type="button" className="maya-text-button" disabled={Boolean(working)} onClick={() => void findModels()}>{working === "models" ? <Loader2 className="animate-spin" size={16}/> : null}Find models</button></div>{models.length > 0 && <select aria-label="Models found" value={models.includes(draft.model) ? draft.model : ""} onChange={(event) => change({ model: event.target.value })}><option value="" disabled>Choose a model</option>{models.map((model) => <option key={model}>{model}</option>)}</select>}</div>
      <Toggle label="Set creativity myself" hint="Leave off to use the model’s own default." on={draft.temperature !== null} onChange={(on) => change({ temperature: on ? .8 : null })}/>
      {draft.temperature !== null && <Slider title="Creativity" value={draft.temperature} min={0} max={2} step={.1} describe={(value) => value.toFixed(1)} onSave={(temperature) => change({ temperature })}/>}
      {mode === "server" && <Toggle label="This model can see images" hint="Used when you watch videos together." on={draft.seesImages} onChange={(seesImages) => change({ seesImages })}/>}
      <Toggle label="Use the built-in AI if mine fails" hint="Your message then goes to Groq instead." on={draft.fallback} onChange={(fallback) => change({ fallback })}/>
      {mode === "device" && <p className="maya-settings-note">Your browser talks to the model directly, so this works only on the device running it. The app must allow this site{draft.provider === "ollama" ? <>: set <code>OLLAMA_ORIGINS={window.location.origin}</code> and restart Ollama</> : draft.provider === "lmstudio" ? ": turn on CORS in its server settings" : " (CORS)"}.</p>}
      <p className="maya-settings-note">Your chats and what {name} learns from them go to {place === "device" ? "this model" : provider && provider.id !== "custom" && draft.baseUrl === provider.baseUrl ? provider.label : "this service"}. Voice notes{mode === "device" ? " and videos" : draft.seesImages ? " and video sound" : ", video sound and video pictures"} still go to Groq, which turns them into text.</p>
      <div className="maya-win-actions"><button type="submit" className="maya-primary-button" disabled={Boolean(working)}>{working === "save" ? "Saving…" : "Save and use"}</button><button type="button" className="maya-text-button" disabled={Boolean(working)} onClick={() => void tryIt()}>{working === "test" ? "Testing…" : "Test it"}</button></div>
    </form>}
    <p className={`maya-settings-status ${status && !status.good ? "bad" : ""}`} role="status">{status?.text}</p>
  </>;
}
