export const KNOWLEDGE_KINDS = ["person", "pet", "place", "work", "study", "interest", "event", "goal", "thing", "topic"] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];

/** The node that stands for the user. Every other node is about someone or something in their life. */
export const SELF_KEY = "@you";
