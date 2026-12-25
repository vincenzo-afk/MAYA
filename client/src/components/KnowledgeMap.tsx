import { Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { MayaDialog } from "@/components/MayaDialog";
import { layoutGraph } from "@/lib/mayaGraph";
import { useMayaName } from "@/lib/mayaName";
import { trpc } from "@/lib/trpc";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { SELF_KEY, type KnowledgeKind } from "@shared/mayaKnowledge";

const KIND_LABELS: Record<KnowledgeKind, string> = { person: "Person", pet: "Pet", place: "Place", work: "Work", study: "Study", interest: "Interest", event: "Event", goal: "Goal", thing: "Thing", topic: "Topic" };
const MOST_SHOWN = 45;

/** Everything Maya connected about the user, as a picture or a list. Anything in it can be removed. */
export function KnowledgeMap({ onClose, onLearnPast }: { onClose: () => void; onLearnPast: () => Promise<number> }) {
  const name = useMayaName();
  const utils = trpc.useUtils();
  const query = trpc.maya.knowledge.useQuery();
  const changed = { onSuccess: () => utils.maya.knowledge.invalidate(), onError: (error: { message: string }) => { toast.error(error.message); } };
  const forgetFact = trpc.maya.forgetFact.useMutation(changed);
  const forgetThing = trpc.maya.forgetThing.useMutation(changed);
  const [view, setView] = useState<"map" | "list">("map");
  const [chosen, setChosen] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [reading, setReading] = useState(false);
  const narrow = useMediaQuery("(max-width: 640px)");
  const [width, height] = narrow ? [360, 400] : [760, 440];
  const nodes = query.data?.nodes ?? [];
  const edges = query.data?.edges ?? [];
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const shown = useMemo(() => [...nodes].sort((a, b) => Number(b.nameKey === SELF_KEY) - Number(a.nameKey === SELF_KEY) || b.mentions - a.mentions).slice(0, narrow ? 24 : MOST_SHOWN), [nodes, narrow]);
  const sizeOf = (mentions: number, self: boolean) => self ? 22 : 9 + Math.min(9, Math.sqrt(mentions) * 2.4);
  const places = useMemo(() => layoutGraph(shown.map((node) => ({ id: node.id, size: sizeOf(node.mentions, node.nameKey === SELF_KEY), fixed: node.nameKey === SELF_KEY })), edges, width, height), [shown, edges, width, height]);
  const label = (id: number) => byId.get(id)?.name ?? "";
  const factsOf = (id: number) => edges.filter((edge) => edge.sourceId === id || edge.targetId === id);
  const near = new Set(chosen === null ? [] : [chosen, ...factsOf(chosen).flatMap((edge) => [edge.sourceId, edge.targetId])]);
  const node = chosen === null ? undefined : byId.get(chosen);
  const busy = forgetFact.isPending || forgetThing.isPending;
  const words = search.trim().toLowerCase();
  const listed = edges.filter((edge) => !words || `${label(edge.sourceId)} ${edge.relation} ${label(edge.targetId)}`.toLowerCase().includes(words));

  const facts = (list: typeof edges) => <ul className="maya-facts">{list.map((edge) => <li key={edge.id}><span><strong>{label(edge.sourceId)}</strong> <em>{edge.relation}</em> <strong>{label(edge.targetId)}</strong></span><button className="maya-icon-button" disabled={busy} onClick={() => forgetFact.mutate({ id: edge.id })} aria-label={`Forget: ${label(edge.sourceId)} ${edge.relation} ${label(edge.targetId)}`} title="Forget this"><Trash2 size={16}/></button></li>)}</ul>;
  const learnPast = async () => {
    setReading(true);
    try { const added = await onLearnPast(); await utils.maya.knowledge.invalidate(); if (!added) toast.info("Nothing to connect yet. Chat about the people and places in your life."); } catch (error) { toast.error(error instanceof Error ? error.message : "That did not work. Please try again."); } finally { setReading(false); }
  };

  return <MayaDialog title="Knowledge map" closeLabel="Close knowledge map" className="maya-modal maya-knowledge" onClose={onClose}>
    <p>How {name} connects the people, places and things you’ve talked about.</p>
    {query.isLoading ? <p className="maya-empty-card" role="status">Opening the map…</p>
      : query.isError ? <p className="maya-empty-card" role="alert">The map could not be loaded. Please try again.</p>
      : !query.data?.available ? <p className="maya-empty-card">The knowledge map needs a small database update before it can start. The steps are in the README under “Update a hosted database”.</p>
      : !edges.length ? <div className="maya-empty-card"><p>Nothing here yet. As you chat, it fills in by itself.</p><button className="maya-text-button" disabled={reading} onClick={() => void learnPast()}>{reading ? "Reading your past chats…" : "Learn from past chats"}</button></div>
      : <>
        <div className="maya-segmented" role="group" aria-label="View">{([["map", "Map"], ["list", "List"]] as const).map(([value, text]) => <button key={value} aria-pressed={view === value} onClick={() => setView(value)}>{text}</button>)}</div>
        {view === "map" ? <>
          <svg className={`maya-map ${chosen !== null ? "has-choice" : ""}`} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`Map of ${nodes.length} things and ${edges.length} facts`} onClick={() => setChosen(null)}>
            {edges.map((edge) => { const [a, b] = [places.get(edge.sourceId), places.get(edge.targetId)]; return a && b && <line key={edge.id} className={chosen !== null && (edge.sourceId === chosen || edge.targetId === chosen) ? "near" : ""} x1={a.x} y1={a.y} x2={b.x} y2={b.y}/>; })}
            {shown.map((item) => { const at = places.get(item.id)!; const self = item.nameKey === SELF_KEY; const size = sizeOf(item.mentions, self); return <g key={item.id} role="button" tabIndex={0} aria-pressed={chosen === item.id} aria-label={`${item.name}, ${self ? "you" : KIND_LABELS[item.kind as KnowledgeKind] ?? "Topic"}`} className={`kind-${self ? "self" : item.kind} ${near.has(item.id) ? "near" : ""}`} transform={`translate(${at.x} ${at.y})`} onClick={(event) => { event.stopPropagation(); setChosen(chosen === item.id ? null : item.id); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setChosen(chosen === item.id ? null : item.id); } }}><circle className="hit" r={Math.max(22, size + 4)}/><circle r={size}/><text y={size + 14}>{item.name.length > 16 ? `${item.name.slice(0, 15)}…` : item.name}</text></g>; })}
          </svg>
          {node ? <div className="maya-map-card"><div><h3>{node.name}</h3><small>{node.nameKey === SELF_KEY ? "The centre of the map" : [KIND_LABELS[node.kind as KnowledgeKind], node.note].filter(Boolean).join(" · ")}</small></div>{node.nameKey !== SELF_KEY && <button className="maya-text-button" disabled={busy} onClick={() => { setChosen(null); forgetThing.mutate({ id: node.id }); }}><Trash2 size={15}/>Forget {node.name}</button>}{facts(factsOf(node.id))}</div>
            : <p className="maya-map-hint">Tap something to see what {name} knows about it.{nodes.length > shown.length ? ` Showing the ${shown.length} you mention most; the list has all ${nodes.length}.` : ""}</p>}
        </> : <><input className="maya-email-input" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" aria-label="Search what Maya knows"/>{listed.length ? facts(listed) : <p className="maya-map-hint">Nothing matches that.</p>}</>}
      </>}
  </MayaDialog>;
}
