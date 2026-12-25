import { Cloud, Laptop, Link2, Loader2, Sparkles } from "lucide-react";
import { useId, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useMayaName } from "@/lib/mayaName";
import { askDeviceModel, isPrivateAddress, listDeviceModels, siteIsLocal } from "@/lib/mayaDeviceAi";
import { AI_PROVIDERS, type AiConnection } from "@shared/mayaSettings";
import { Choice, Section, Slider, Toggle } from "./controls";

type Place = "built-in" | "service" | "device" | "custom";
const placeOf = (connection: AiConnection): Place => connection.mode === "built-in" ? "built-in" : connection.provider === "custom" ? "custom" : connection.mode === "device" || isPrivateAddress(connection.baseUrl) ? "device" : "service";

export function AiSettings({ saved, onSaved }: { saved: AiConnection; onSaved: (connection: AiConnection) => void }) {
  const name = useMayaName();
  const [draft, setDraft] = useState<AiConnection>(() => ({ ...saved, exact: saved.provider === "custom" }));
  const [place, setPlace] = useState<Place>(() => placeOf(saved));
  // Undefined keeps the saved key. The saved key itself never comes back to the browser.
  const [key, setKey] = useState<string>();
  const [headers, setHeaders] = useState<string>();
  const [ownKeyHeader, setOwnKeyHeader] = useState(Boolean(saved.keyHeader));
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
  const mode = place === "built-in" ? "built-in" as const : !siteIsLocal() && (place === "device" || (place === "custom" && isPrivateAddress(draft.baseUrl))) ? "device" as const : "server" as const;
  const change = (patch: Partial<AiConnection>) => { setDraft((current) => ({ ...current, ...patch })); setStatus(null); };
  const input = () => { const { hasKey: _hasKey, headerNames: _headerNames, ...connection } = draft; return { ...connection, mode, keyHeader: ownKeyHeader ? connection.keyHeader : "", ...(key === undefined ? {} : { key: key.trim() || null }), ...(headers === undefined ? {} : { headers: headers.trim() || null }) }; };

  const run = async (kind: typeof working, action: () => Promise<string>) => {
    setWorking(kind); setStatus(null);
    try { setStatus({ good: true, text: await action() }); } catch (error) { setStatus({ good: false, text: error instanceof Error ? error.message : "That did not work. Please try again." }); } finally { setWorking(""); }
  };
  const store = async (connection: ReturnType<typeof input>) => {
    const next = await save.mutateAsync(connection);
    // Whatever was typed while this was saving stays in the form.
    setDraft((current) => current !== draft ? current : next.mode === "built-in" ? { ...next, exact: current.exact } : next);
    setKey((current) => current === key ? undefined : current); setHeaders((current) => current === headers ? undefined : current); onSaved(next);
    void utils.maya.bootstrap.invalidate();
  };
  const useProvider = (entry: (typeof AI_PROVIDERS)[number]) => {
    change({ provider: entry.id, baseUrl: entry.baseUrl, model: "", exact: entry.id === "custom", keyHeader: "", extraBody: "" });
    setKey(undefined); setHeaders(undefined); setOwnKeyHeader(false); setModels([]);
  };
  const choosePlace = (next: Place) => {
    setPlace(next); setModels([]); setStatus(null);
    if (next === "built-in") { if (saved.mode !== "built-in") void run("save", async () => { await store({ ...input(), mode: "built-in" }); return `${name} is using the built-in AI again.`; }); return; }
    const suits = (entry: (typeof AI_PROVIDERS)[number]) => next === "custom" ? entry.id === "custom" : entry.id !== "custom" && entry.local === (next === "device");
    if (!AI_PROVIDERS.some((entry) => entry.id === draft.provider && suits(entry))) useProvider(AI_PROVIDERS.find(suits)!);
  };
  const findModels = () => run("models", async () => {
    const found = mode === "device" ? await listDeviceModels(draft) : await list.mutateAsync(input());
    setModels(found);
    if (!draft.model) setDraft((current) => ({ ...current, model: found[0] }));
    return `${found.length} model${found.length === 1 ? "" : "s"} found. Pick one below.`;
  });
  const tryIt = () => run("test", async () => {
    if (!draft.model && !draft.exact) throw new Error("Choose or type a model name.");
    const started = Date.now();
    const result = mode === "device" ? { reply: await askDeviceModel(draft, [{ role: "user", content: "Say hello in five words or fewer." }]), milliseconds: Date.now() - started } : await test.mutateAsync(input());
    return `It works. “${result.reply.slice(0, 120)}” (${(result.milliseconds / 1000).toFixed(1)} s)`;
  });

  return <>
    <Section title={`Which AI should ${name} use?`}><div className="maya-ai-places" role="group" aria-label="AI model">{([
      ["built-in", Sparkles, "The built-in AI", "Ready to use. Runs on Groq."],
      ["service", Cloud, "Another AI service", "Use your own account and key."],
      ["device", Laptop, "On my own computer", "Ollama, LM Studio and similar."],
      ["custom", Link2, "Custom endpoint", "Any address, with your own key, headers and options."],
    ] as const).map(([value, Icon, label, hint]) => <button key={value} aria-pressed={place === value} disabled={Boolean(working)} onClick={() => choosePlace(value)}><Icon size={19}/><span><strong>{label}</strong><small>{hint}</small></span></button>)}</div></Section>

    {place !== "built-in" && <form onSubmit={(event) => { event.preventDefault(); void run("save", async () => { await store(input()); return `Saved. ${name} now answers with ${draft.model || "your endpoint"}.`; }); }}>
      {place !== "custom" && <Section title={place === "device" ? "App" : "Service"}><div className="maya-chips" role="group" aria-label="AI service">{AI_PROVIDERS.filter((entry) => entry.id !== "custom" && entry.local === (place === "device")).map((entry) => <button type="button" key={entry.id} aria-pressed={draft.provider === entry.id} onClick={() => useProvider(entry)}>{entry.label}</button>)}</div></Section>}
      <div className="maya-settings-section"><label htmlFor={`${id}-url`}>{place === "custom" ? "Endpoint URL" : "Address"}</label><input id={`${id}-url`} type="url" inputMode="url" required maxLength={600} value={draft.baseUrl} onChange={(event) => change({ baseUrl: event.target.value })} placeholder={place === "custom" ? "https://api.example.com/v1/chat/completions" : place === "device" ? "http://localhost:8080/v1" : "https://api.example.com/v1"}/>{place === "custom" && <p>The full address that messages are posted to. It must accept OpenAI-style chat messages.</p>}</div>
      {mode === "server" && <div className="maya-settings-section"><label htmlFor={`${id}-key`}>API key{place === "service" ? "" : " (if it needs one)"}</label><input id={`${id}-key`} type="password" autoComplete="off" maxLength={4000} value={key ?? ""} onChange={(event) => { setKey(event.target.value); setStatus(null); }} placeholder={saved.hasKey && sameService ? "Saved. Type to replace it" : "Paste your key"}/><p>Stored encrypted, and never shown again.{saved.hasKey && sameService && key === undefined && <> <button type="button" className="maya-link-button" onClick={() => setKey("")}>Remove saved key</button></>}{key === "" && saved.hasKey && " It will be removed when you save."}</p></div>}
      <div className="maya-settings-section"><label htmlFor={`${id}-model`}>Model{place === "custom" ? " (if it needs one)" : ""}</label><div className="maya-field-row"><input id={`${id}-model`} type="text" required={place !== "custom"} maxLength={160} autoCapitalize="none" spellCheck={false} value={draft.model} onChange={(event) => change({ model: event.target.value })} placeholder={place === "device" ? "llama3.2" : "Model name"}/><button type="button" className="maya-text-button" disabled={Boolean(working)} onClick={() => void findModels()}>{working === "models" ? <Loader2 className="animate-spin" size={16}/> : null}Find models</button></div>{models.length > 0 && <select aria-label="Models found" value={models.includes(draft.model) ? draft.model : ""} onChange={(event) => change({ model: event.target.value })}><option value="" disabled>Choose a model</option>{models.map((model) => <option key={model}>{model}</option>)}</select>}</div>
      {place === "custom" && mode === "server" && <>
        <Choice title="How to send the key" value={ownKeyHeader ? "own" : "bearer"} options={[["bearer", "Authorization: Bearer"], ["own", "Its own header"]]} onChange={(value) => { setOwnKeyHeader(value === "own"); change({ keyHeader: value === "own" ? draft.keyHeader || "x-api-key" : "" }); }}/>
        {ownKeyHeader && <div className="maya-settings-section"><label htmlFor={`${id}-key-header`}>Header name</label><input id={`${id}-key-header`} type="text" required maxLength={80} autoCapitalize="none" spellCheck={false} value={draft.keyHeader} onChange={(event) => change({ keyHeader: event.target.value })} placeholder="x-api-key"/></div>}
        <div className="maya-settings-section"><label htmlFor={`${id}-headers`}>Extra headers</label><textarea id={`${id}-headers`} className="maya-code" rows={2} maxLength={6000} autoCapitalize="none" spellCheck={false} value={headers ?? ""} onChange={(event) => { setHeaders(event.target.value); setStatus(null); }} placeholder={saved.headerNames.length && sameService ? `Saved: ${saved.headerNames.join(", ")}. Type to replace them` : "X-Team: maya"}/><p>One per line. Stored encrypted, like the key.{saved.headerNames.length > 0 && sameService && headers === undefined && <> <button type="button" className="maya-link-button" onClick={() => setHeaders("")}>Remove saved headers</button></>}{headers === "" && saved.headerNames.length > 0 && " They will be removed when you save."}</p></div>
      </>}
      <details className="maya-more-options" open={place === "custom" || Boolean(draft.extraBody || draft.maxTokens || !draft.stream) || undefined}><summary>More options</summary>
        <div className="maya-settings-section"><label htmlFor={`${id}-limit`}>Longest reply, in tokens</label><input id={`${id}-limit`} type="number" inputMode="numeric" min={16} max={200000} step={1} value={draft.maxTokens ?? ""} onChange={(event) => change({ maxTokens: event.target.value ? Math.round(Number(event.target.value)) : null })} placeholder="4096"/></div>
        <div className="maya-settings-section"><label htmlFor={`${id}-body`}>Extra request fields</label><textarea id={`${id}-body`} className="maya-code" rows={3} maxLength={4000} autoCapitalize="none" spellCheck={false} value={draft.extraBody} onChange={(event) => change({ extraBody: event.target.value })} placeholder={'{"top_p": 0.9}'}/><p>JSON that is added to every request. Don’t put keys here.</p></div>
        <Toggle label="Show replies as they are written" hint="Turn off if the endpoint cannot stream." on={draft.stream} onChange={(stream) => change({ stream })}/>
      </details>
      <Toggle label="Set creativity myself" hint="Leave off to use the model’s own default." on={draft.temperature !== null} onChange={(on) => change({ temperature: on ? .8 : null })}/>
      {draft.temperature !== null && <Slider title="Creativity" value={draft.temperature} min={0} max={2} step={.1} describe={(value) => value.toFixed(1)} onSave={(temperature) => change({ temperature })}/>}
      {mode === "server" && <Toggle label="This model can see images" hint="Used when you watch videos together." on={draft.seesImages} onChange={(seesImages) => change({ seesImages })}/>}
      <Toggle label="Use the built-in AI if mine fails" hint="Your message then goes to Groq instead." on={draft.fallback} onChange={(fallback) => change({ fallback })}/>
      {mode === "device" && <p className="maya-settings-note">Your browser talks to the model directly, so this works only on {place === "custom" ? "a device that can reach that address, and no key or extra headers are sent" : "the device running it"}. The app must allow this site{draft.provider === "ollama" ? <>: set <code>OLLAMA_ORIGINS={window.location.origin}</code> and restart Ollama</> : draft.provider === "lmstudio" ? ": turn on CORS in its server settings" : " (CORS)"}.</p>}
      <p className="maya-settings-note">Your chats and what {name} learns from them go to {place === "device" ? "this model" : place === "custom" ? "this endpoint" : provider && provider.id !== "custom" && draft.baseUrl === provider.baseUrl ? provider.label : "this service"}. Voice notes{mode === "device" ? " and videos" : draft.seesImages ? " and video sound" : ", video sound and video pictures"} still go to Groq, which turns them into text.</p>
      <div className="maya-win-actions"><button type="submit" className="maya-primary-button" disabled={Boolean(working)}>{working === "save" ? "Saving…" : "Save and use"}</button><button type="button" className="maya-text-button" disabled={Boolean(working)} onClick={() => void tryIt()}>{working === "test" ? "Testing…" : "Test it"}</button></div>
    </form>}
    <p className={`maya-settings-status ${status && !status.good ? "bad" : ""}`} role="status">{status?.text}</p>
  </>;
}
