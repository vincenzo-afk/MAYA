import { answerText, chatAddress, modelsAddress } from "../../shared/mayaSettings";
import { ENV, isLocalStorageMode } from "./env";
import { fetchPublicUrl, PrivateAddressError } from "./safeFetch";

export type Role = "system" | "user" | "assistant" | "tool" | "function";

export type TextContent = {
  type: "text";
  text: string;
};

export type ImageContent = {
  type: "image_url";
  image_url: {
    url: string;
    detail?: "auto" | "low" | "high";
  };
};

export type FileContent = {
  type: "file_url";
  file_url: {
    url: string;
    mime_type?: "audio/mpeg" | "audio/wav" | "application/pdf" | "audio/mp4" | "video/mp4" ;
  };
};

export type MessageContent = string | TextContent | ImageContent | FileContent;

export type Message = {
  role: Role;
  content: MessageContent | MessageContent[];
  name?: string;
  tool_call_id?: string;
};

export type Tool = {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
};

export type ToolChoicePrimitive = "none" | "auto" | "required";
export type ToolChoiceByName = { name: string };
export type ToolChoiceExplicit = {
  type: "function";
  function: {
    name: string;
  };
};

export type ToolChoice =
  | ToolChoicePrimitive
  | ToolChoiceByName
  | ToolChoiceExplicit;

/** A model the user connected themselves: any service that speaks the chat-completions format. */
export type LlmTarget = { baseUrl: string; exact: boolean; key?: string; keyHeader: string; headers: Record<string, string>; extraBody: Record<string, unknown>; model: string; temperature?: number | null; stream: boolean };

/** A problem with the user's own AI connection. The message is written for them and safe to show. */
export class AiConnectionError extends Error {}

export type InvokeParams = {
  target?: LlmTarget;
  messages: Message[];
  tools?: Tool[];
  toolChoice?: ToolChoice;
  tool_choice?: ToolChoice;
  maxTokens?: number;
  max_tokens?: number;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
  model?: string;
  thinking?: Record<string, unknown>;
  reasoning?: Record<string, unknown>;
  reasoningEffort?: "none" | "low" | "medium" | "high";
  /** Fewer retries suit live features, where a late answer is worse than none. */
  maxRetries?: number;
};

export type ToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

export type InvokeResult = {
  id: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: Role;
      content: string | Array<TextContent | ImageContent | FileContent>;
      tool_calls?: ToolCall[];
    };
    finish_reason: string | null;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
};

export type JsonSchema = {
  name: string;
  schema: Record<string, unknown>;
  strict?: boolean;
};

export type OutputSchema = JsonSchema;

export type ResponseFormat =
  | { type: "text" }
  | { type: "json_object" }
  | { type: "json_schema"; json_schema: JsonSchema };

const ensureArray = (
  value: MessageContent | MessageContent[]
): MessageContent[] => (Array.isArray(value) ? value : [value]);

const normalizeContentPart = (
  part: MessageContent
): TextContent | ImageContent | FileContent => {
  if (typeof part === "string") {
    return { type: "text", text: part };
  }

  if (part.type === "text") {
    return part;
  }

  if (part.type === "image_url") {
    return part;
  }

  if (part.type === "file_url") {
    return part;
  }

  throw new Error("Unsupported message content part");
};

const normalizeMessage = (message: Message) => {
  const { role, name, tool_call_id } = message;

  if (role === "tool" || role === "function") {
    const content = ensureArray(message.content)
      .map(part => (typeof part === "string" ? part : JSON.stringify(part)))
      .join("\n");

    return {
      role,
      name,
      tool_call_id,
      content,
    };
  }

  const contentParts = ensureArray(message.content).map(normalizeContentPart);

  // If there's only text content, collapse to a single string for compatibility
  if (contentParts.length === 1 && contentParts[0].type === "text") {
    return {
      role,
      name,
      content: contentParts[0].text,
    };
  }

  return {
    role,
    name,
    content: contentParts,
  };
};

const normalizeToolChoice = (
  toolChoice: ToolChoice | undefined,
  tools: Tool[] | undefined
): "none" | "auto" | ToolChoiceExplicit | undefined => {
  if (!toolChoice) return undefined;

  if (toolChoice === "none" || toolChoice === "auto") {
    return toolChoice;
  }

  if (toolChoice === "required") {
    if (!tools || tools.length === 0) {
      throw new Error(
        "tool_choice 'required' was provided but no tools were configured"
      );
    }

    if (tools.length > 1) {
      throw new Error(
        "tool_choice 'required' needs a single tool or specify the tool name explicitly"
      );
    }

    return {
      type: "function",
      function: { name: tools[0].function.name },
    };
  }

  if ("name" in toolChoice) {
    return {
      type: "function",
      function: { name: toolChoice.name },
    };
  }

  return toolChoice;
};

const GROQ_CHAT_MODEL = "openai/gpt-oss-120b";

const usesGroq = () => ENV.groqApiKey.trim().length > 0;

const resolveApiUrl = () => {
  if (usesGroq()) return "https://api.groq.com/openai/v1/chat/completions";
  return ENV.forgeApiUrl && ENV.forgeApiUrl.trim().length > 0
    ? `${ENV.forgeApiUrl.replace(/\/$/, "")}/v1/chat/completions`
    : "https://forge.manus.im/v1/chat/completions";
};

const resolveApiKey = () => usesGroq() ? ENV.groqApiKey : ENV.forgeApiKey;

const assertApiKey = () => {
  if (!resolveApiKey()) {
    throw new Error("A server-side LLM API key is not configured");
  }
};

const normalizeResponseFormat = ({
  responseFormat,
  response_format,
  outputSchema,
  output_schema,
}: {
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
}):
  | { type: "json_schema"; json_schema: JsonSchema }
  | { type: "text" }
  | { type: "json_object" }
  | undefined => {
  const explicitFormat = responseFormat || response_format;
  if (explicitFormat) {
    if (
      explicitFormat.type === "json_schema" &&
      !explicitFormat.json_schema?.schema
    ) {
      throw new Error(
        "responseFormat json_schema requires a defined schema object"
      );
    }
    return explicitFormat;
  }

  const schema = outputSchema || output_schema;
  if (!schema) return undefined;

  if (!schema.name || !schema.schema) {
    throw new Error("outputSchema requires both name and schema");
  }

  return {
    type: "json_schema",
    json_schema: {
      name: schema.name,
      schema: schema.schema,
      ...(typeof schema.strict === "boolean" ? { strict: schema.strict } : {}),
    },
  };
};

const RETRY_MAX_RETRIES = 4;
const RETRY_BASE_DELAY_MS = 500;
const RETRY_MAX_DELAY_MS = 30_000;

type FetchInit = NonNullable<Parameters<typeof fetch>[1]>;

const sleep = (ms: number) =>
  new Promise<void>(resolve => setTimeout(resolve, ms));

const parseRetryAfter = (value: string | null): number | undefined => {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - Date.now());
};

// Equal-jitter exponential backoff. The cap/2 floor guarantees a minimum
// delay so a misbehaving caller loop slows down instead of hammering the
// upstream while it keeps returning errors.
const computeBackoffDelay = (
  attempt: number,
  retryAfterMs?: number
): number => {
  const cap = Math.min(RETRY_BASE_DELAY_MS * 2 ** attempt, RETRY_MAX_DELAY_MS);
  const jittered = cap / 2 + Math.random() * (cap / 2);
  return Math.min(Math.max(jittered, retryAfterMs ?? 0), RETRY_MAX_DELAY_MS);
};

// Retries rate limits, timeouts, server errors and network errors with exponential backoff, then
// returns the final Response so callers keep their existing error handling.
const fetchWithBackoff = async (
  url: string,
  init: FetchInit,
  maxRetries = RETRY_MAX_RETRIES
): Promise<Response> => {
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, init);
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      if (response.ok || !retryable || attempt === maxRetries) {
        return response;
      }

      const retryAfterMs = parseRetryAfter(
        response.headers.get("retry-after")
      );
      try {
        await response.body?.cancel();
      } catch {
        // Body already settled; nothing to clean up.
      }
      console.warn(
        `LLM request retry ${attempt + 1}/${maxRetries} after status ${response.status}`
      );
      await sleep(computeBackoffDelay(attempt, retryAfterMs));
    } catch (error) {
      lastError = error;
      if (attempt === maxRetries) throw error;
      console.warn(
        `LLM request retry ${attempt + 1}/${maxRetries} after network error`
      );
      await sleep(computeBackoffDelay(attempt));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("LLM request failed after exhausting retries");
};

const TARGET_TIMEOUT_MS = 180_000;

/** On this computer any address is the user's own business. A hosted server must not be steered into private networks. */
async function fetchTarget(target: LlmTarget, url: string, init: RequestInit, timeout = TARGET_TIMEOUT_MS): Promise<Response> {
  const headers = { "content-type": "application/json", ...(target.key ? target.keyHeader ? { [target.keyHeader.toLowerCase()]: target.key } : { authorization: `Bearer ${target.key}` } : {}), ...target.headers };
  const request = { ...init, headers, signal: AbortSignal.timeout(timeout) };
  let response: Response;
  try {
    response = isLocalStorageMode() ? await fetch(url, { ...request, redirect: "manual" }) : await fetchPublicUrl(url, request);
  } catch (error) {
    if (error instanceof PrivateAddressError || (error as { cause?: unknown })?.cause instanceof PrivateAddressError) {
      throw new AiConnectionError("This server can only reach public https:// addresses. For a model on your own computer, choose “On my own computer” in Settings.");
    }
    if (error instanceof Error && error.name === "TimeoutError") throw new AiConnectionError("Your AI model took too long to answer.");
    throw new AiConnectionError("Your AI model could not be reached. Check the address, and that it is running.");
  }
  if (response.ok) return response;
  const body = await response.text().catch(() => "");
  let detail = "";
  try { const { error } = JSON.parse(body); detail = typeof error === "string" ? error : error?.message ?? ""; } catch { /* not JSON */ }
  const reason = response.status === 401 || response.status === 403 ? "Your AI service refused the API key."
    : response.status === 429 ? "Your AI service says you have reached its limit. Try again later."
    : response.status === 404 ? "Your AI service does not know that model or address."
    : response.status < 400 ? "That address redirects somewhere else. Enter the final address."
    : `Your AI service answered with an error (${response.status}).`;
  throw new AiConnectionError(detail && ![401, 403].includes(response.status) ? `${reason} It said: ${detail.slice(0, 160)}` : reason);
}

/** Only the fields every compatible service understands, so extras never break a user's model. */
function targetPayload(target: LlmTarget, params: Pick<InvokeParams, "messages" | "maxTokens">, stream: boolean) {
  const limit = new URL(target.baseUrl).hostname === "api.openai.com" ? "max_completion_tokens" : "max_tokens";
  return JSON.stringify({
    ...(target.model ? { model: target.model } : {}),
    messages: params.messages.map(normalizeMessage),
    ...(stream ? { stream: true } : {}),
    ...(params.maxTokens ? { [limit]: params.maxTokens } : {}),
    ...(typeof target.temperature === "number" ? { temperature: target.temperature } : {}),
    ...target.extraBody,
  });
}

export async function listTargetModels(target: LlmTarget): Promise<string[]> {
  const address = modelsAddress(target);
  if (!address) throw new AiConnectionError("This endpoint cannot list its models. Type the model name, or leave it empty if it needs none.");
  const response = await fetchTarget(target, address, { method: "GET" }, 15_000);
  const body = await response.json().catch(() => null) as { data?: Array<{ id?: unknown }> } | null;
  const models = (body?.data ?? []).map((model) => model.id).filter((id): id is string => typeof id === "string").slice(0, 500);
  if (!models.length) throw new AiConnectionError("That service did not list any models. You can type the model name instead.");
  return models.sort((a, b) => a.localeCompare(b));
}

export async function invokeLLM(params: InvokeParams): Promise<InvokeResult> {
  if (params.target) {
    const response = await fetchTarget(params.target, chatAddress(params.target), { method: "POST", body: targetPayload(params.target, params, false) });
    const result = await response.json().catch(() => null) as InvokeResult | null;
    if (!result) throw new AiConnectionError("Your AI service did not answer in the expected format.");
    return { ...result, choices: [{ index: 0, message: { role: "assistant", content: answerText(result) }, finish_reason: null }] };
  }
  assertApiKey();

  const {
    messages,
    tools,
    toolChoice,
    tool_choice,
    outputSchema,
    output_schema,
    responseFormat,
    response_format,
    model,
    thinking,
    reasoning,
    maxTokens,
    max_tokens,
    reasoningEffort,
    maxRetries,
  } = params;

  const payload: Record<string, unknown> = {
    messages: messages.map(normalizeMessage),
  };

  if (tools && tools.length > 0) {
    payload.tools = tools;
  }

  const normalizedToolChoice = normalizeToolChoice(
    toolChoice || tool_choice,
    tools
  );
  if (normalizedToolChoice) {
    payload.tool_choice = normalizedToolChoice;
  }

  const resolvedMaxTokens = max_tokens ?? maxTokens;
  if (typeof resolvedMaxTokens === "number") {
    payload.max_tokens = resolvedMaxTokens;
  }

  if (thinking) {
    payload.thinking = thinking;
  }
  if (reasoning) {
    payload.reasoning = reasoning;
  }
  if (reasoningEffort && usesGroq()) payload.reasoning_effort = reasoningEffort;

  const normalizedResponseFormat = normalizeResponseFormat({
    responseFormat,
    response_format,
    outputSchema,
    output_schema,
  });

  const resolvedModel = model ?? (usesGroq()
    ? normalizedResponseFormat?.type === "json_schema"
      ? "openai/gpt-oss-20b"
      : GROQ_CHAT_MODEL
    : undefined);
  if (resolvedModel) payload.model = resolvedModel;

  if (normalizedResponseFormat) {
    payload.response_format = normalizedResponseFormat;
  }

  const response = await fetchWithBackoff(resolveApiUrl(), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${resolveApiKey()}`,
    },
    body: JSON.stringify(payload),
  }, maxRetries);

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `LLM invoke failed: ${response.status} ${response.statusText} – ${errorText}`
    );
  }

  return (await response.json()) as InvokeResult;
}

/** Opens an OpenAI-compatible server-sent event stream. The caller owns the body reader. */
export async function invokeLLMStream(params: Pick<InvokeParams, "target" | "messages" | "model" | "maxTokens" | "max_tokens">): Promise<Response> {
  if (params.target) return fetchTarget(params.target, chatAddress(params.target), { method: "POST", body: targetPayload(params.target, params, params.target.stream) });
  assertApiKey();
  const payload: Record<string, unknown> = {
    messages: params.messages.map(normalizeMessage),
    stream: true,
  };
  const resolvedModel = params.model ?? (usesGroq() ? GROQ_CHAT_MODEL : undefined);
  if (resolvedModel) payload.model = resolvedModel;
  // Reasoning shares the token budget, so keep it short for quick conversational replies.
  if (resolvedModel === GROQ_CHAT_MODEL) payload.reasoning_effort = "low";
  const maxTokens = params.max_tokens ?? params.maxTokens;
  if (typeof maxTokens === "number") payload.max_tokens = maxTokens;

  const response = await fetchWithBackoff(resolveApiUrl(), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "text/event-stream",
      authorization: `Bearer ${resolveApiKey()}`,
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`LLM stream failed: ${response.status} ${response.statusText} – ${errorText}`);
  }
  return response;
}

export type ModelInfo = {
  id: string;
  object: string;
  created: number;
  owned_by: string;
};

export type ModelsResponse = {
  object: string;
  data: ModelInfo[];
};

export async function listLLMModels(): Promise<ModelsResponse> {
  assertApiKey();

  const url = usesGroq()
    ? "https://api.groq.com/openai/v1/models"
    : ENV.forgeApiUrl && ENV.forgeApiUrl.trim().length > 0
      ? `${ENV.forgeApiUrl.replace(/\/$/, "")}/v1/models`
      : "https://forge.manus.im/v1/models";

  const response = await fetchWithBackoff(url, {
    headers: { authorization: `Bearer ${resolveApiKey()}` },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `List LLM models failed: ${response.status} ${response.statusText} – ${errorText}`
    );
  }

  return (await response.json()) as ModelsResponse;
}
