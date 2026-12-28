import "server-only";

import { env } from "@/env";
import { TRPCError } from "@trpc/server";
import { setTimeout as sleep } from "node:timers/promises";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const FREE_MODEL = "openrouter/free";
const TIMEOUT_MS = 45_000;

// Free models that read images, best first. OpenRouter moves to the next one
// when a model is busy or down. FREE_MODEL could also pick a slow reasoning
// model that runs out of time, so it is only the last resort; it also covers
// the day these models are retired.
const FREE_VISION_MODELS = [
  "particle-ai/particle-1:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-31b-it:free",
];
// They are often full, but refuse within a second or two and free up quickly.
// Every attempt spends one of the account's daily free requests, so only a few.
const BUSY_RETRY_DELAYS_MS = [4_000, 8_000];
const BUSY_STATUSES = new Set([429, 502, 503, 504]);

type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

// With an image, the free router only picks models that can read images
type ChatMessage = {
  role: "system" | "user";
  content: string | ContentPart[];
};

type CompletionOptions = {
  messages: ChatMessage[];
  temperature: number;
  maxTokens: number;
  jsonSchema?: {
    name: string;
    schema: object;
  };
};

type OpenRouterResponse = {
  model?: string;
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
  error?: {
    message?: string;
  };
};

const isTimeout = (error: unknown) =>
  error instanceof Error &&
  (error.name === "TimeoutError" || error.name === "AbortError");

const readContent = (content: unknown) => {
  if (typeof content === "string") {
    return content;
  }

  if (!Array.isArray(content)) {
    return "";
  }

  return content
    .map((part) => {
      if (!part || typeof part !== "object" || !("text" in part)) {
        return "";
      }

      return typeof part.text === "string" ? part.text : "";
    })
    .join("");
};

export const assertOpenRouterConfigured = () => {
  if (!env.OPENROUTER_API_KEY) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message:
        "La IA no está configurada. Añade OPENROUTER_API_KEY en el servidor.",
    });
  }
};

const postCompletion = async (
  body: Record<string, unknown>,
  timeoutMs = TIMEOUT_MS,
) => {
  try {
    return await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": env.BETTER_AUTH_URL ?? "http://localhost:3000",
        "X-Title": "Recipe Hub",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (isTimeout(error)) {
      throw new TRPCError({
        code: "TIMEOUT",
        message: "El modelo gratuito tardó demasiado. Inténtalo de nuevo.",
      });
    }

    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "No se pudo contactar con OpenRouter.",
    });
  }
};

const failForStatus = (status: number): never => {
  if (status === 429) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message:
        "OpenRouter ha limitado las peticiones gratuitas. Espera un poco e inténtalo de nuevo.",
    });
  }

  if (status === 401 || status === 403) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "La clave de OpenRouter no es válida.",
    });
  }

  if (status === 402) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "OpenRouter ha rechazado la petición gratuita.",
    });
  }

  // Every free model it tried is down or full
  if (status === 502 || status === 503 || status === 504) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message:
        "Los modelos gratuitos no están disponibles ahora mismo. Inténtalo de nuevo en unos minutos.",
    });
  }

  throw new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "OpenRouter no pudo generar una respuesta.",
  });
};

const completionBody = (options: CompletionOptions) => {
  const body: Record<string, unknown> = {
    messages: options.messages,
    temperature: options.temperature,
    max_tokens: options.maxTokens,
  };

  if (options.jsonSchema) {
    body.response_format = {
      type: "json_schema",
      json_schema: {
        name: options.jsonSchema.name,
        strict: true,
        schema: options.jsonSchema.schema,
      },
    };
  }

  return body;
};

const readCompletion = async (response: Response) => {
  if (!response.ok) {
    failForStatus(response.status);
  }

  let data: OpenRouterResponse;
  try {
    data = (await response.json()) as OpenRouterResponse;
  } catch {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "OpenRouter no pudo generar una respuesta.",
    });
  }
  if (data.error) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "OpenRouter no pudo generar una respuesta.",
    });
  }

  const content = readContent(data.choices?.[0]?.message?.content).trim();
  if (!content) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "El modelo no devolvió texto.",
    });
  }

  return content;
};

export const completeWithFreeModel = async (options: CompletionOptions) => {
  assertOpenRouterConfigured();

  const body = { model: FREE_MODEL, ...completionBody(options) };
  let response = await postCompletion(body);
  if (
    (response.status === 400 || response.status === 422) &&
    options.jsonSchema
  ) {
    const withoutSchema: Record<string, unknown> = { ...body };
    delete withoutSchema.response_format;
    response = await postCompletion(withoutSchema);
  }

  return readCompletion(response);
};

/** For messages with an image. All attempts together share one timeout. */
export const completeWithFreeVisionModel = async (
  options: CompletionOptions,
) => {
  assertOpenRouterConfigured();

  const body = { ...completionBody(options), reasoning: { enabled: false } };
  const deadline = Date.now() + TIMEOUT_MS;
  const attempt = (models: Record<string, unknown>) =>
    postCompletion({ ...models, ...body }, deadline - Date.now());

  let response = await attempt({ models: FREE_VISION_MODELS });
  for (const delay of BUSY_RETRY_DELAYS_MS) {
    if (!BUSY_STATUSES.has(response.status)) break;
    // Not worth waiting if the next answer couldn't arrive in time
    if (deadline - Date.now() < delay * 2) break;
    await sleep(delay);
    response = await attempt({ models: FREE_VISION_MODELS });
  }

  const modelsUnavailable =
    BUSY_STATUSES.has(response.status) ||
    response.status === 400 ||
    response.status === 404;
  if (modelsUnavailable && Date.now() < deadline) {
    response = await attempt({ model: FREE_MODEL });
  }

  return readCompletion(response);
};
