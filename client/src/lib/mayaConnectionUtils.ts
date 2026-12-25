export const CONNECTION_PROMPTS = [
  "Ask me a this-or-that question, then tell me your pick.",
  "I need a short break. What should I do for two minutes?",
  "Ask me something nobody has asked me this week.",
  "Help me plan the rest of my day.",
] as const;

export function buildLittleWinMessage(win: string) {
  return `I had a small win: ${win.trim()}`;
}

export function pickConnectionPrompt(random: () => number = Math.random) {
  const index = Math.min(CONNECTION_PROMPTS.length - 1, Math.max(0, Math.floor(random() * CONNECTION_PROMPTS.length)));
  return CONNECTION_PROMPTS[index];
}
