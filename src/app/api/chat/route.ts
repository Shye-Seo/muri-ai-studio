import { NextResponse } from "next/server";
import { isAllowedBaseUrl, resolveBaseUrl } from "@/lib/providers";
import { resolveApiKey } from "@/lib/server-keys";
import type { ProviderId } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface Body {
  provider: ProviderId;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  temperature?: number;
  maxTokens?: number;
  messages: { role: "system" | "user" | "assistant"; content: string }[];
}

interface ChatResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

class ProviderError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function mapStatus(status: number, bodyText: string): ProviderError {
  const snippet = bodyText.slice(0, 500);
  if (status === 401 || status === 403) return new ProviderError("auth", snippet, status);
  if (status === 429) return new ProviderError("limit", snippet, status);
  if (status >= 500) return new ProviderError("provider", snippet, status);
  return new ProviderError("request", snippet, status);
}

async function postJson(url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
      cache: "no-store",
    });
  } catch (error) {
    throw new ProviderError("network", error instanceof Error ? error.message : "연결 실패", 0);
  }
  const text = await res.text();
  if (!res.ok) throw mapStatus(res.status, text);
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new ProviderError("request", "제공자 응답을 JSON으로 읽지 못했습니다", res.status);
  }
}

function splitSystem(messages: Body["messages"]): { system: string; rest: Body["messages"] } {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  return { system, rest: messages.filter((m) => m.role !== "system") };
}

async function callOpenAICompatible(body: Body, signal: AbortSignal): Promise<ChatResult> {
  const base = resolveBaseUrl(body.provider, body.baseUrl);
  const url = `${base}/chat/completions`;
  const headers: Record<string, string> = {};
  if (body.apiKey) headers.authorization = `Bearer ${body.apiKey}`;
  if (body.provider === "openrouter") {
    headers["HTTP-Referer"] = "http://localhost:3000";
    headers["X-Title"] = "MURI";
  }
  if (body.provider === "ollama" && !body.apiKey) headers.authorization = "Bearer ollama";

  const payload = await postJson(
    url,
    headers,
    {
      model: body.model,
      messages: body.messages,
      temperature: body.temperature ?? 0.4,
      max_tokens: body.maxTokens ?? 1200,
      stream: false,
    },
    signal,
  );

  const choices = payload.choices as { message?: { content?: string } }[] | undefined;
  const text = choices?.[0]?.message?.content ?? "";
  if (!text) throw new ProviderError("request", "빈 응답입니다(모델명·키를 확인하세요)", 200);
  const usage = payload.usage as { prompt_tokens?: number; completion_tokens?: number } | undefined;
  return { text, inputTokens: usage?.prompt_tokens ?? 0, outputTokens: usage?.completion_tokens ?? 0 };
}

async function callAnthropic(body: Body, signal: AbortSignal): Promise<ChatResult> {
  const base = resolveBaseUrl(body.provider, body.baseUrl);
  const { system, rest } = splitSystem(body.messages);
  const payload = await postJson(
    `${base}/messages`,
    {
      "x-api-key": body.apiKey ?? "",
      "anthropic-version": "2023-06-01",
    },
    {
      model: body.model,
      system,
      max_tokens: body.maxTokens ?? 1200,
      temperature: body.temperature ?? 0.4,
      messages: rest.map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content })),
    },
    signal,
  );
  const content = payload.content as { type: string; text?: string }[] | undefined;
  const text = (content ?? [])
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("");
  if (!text) throw new ProviderError("request", "빈 응답입니다", 200);
  const usage = payload.usage as { input_tokens?: number; output_tokens?: number } | undefined;
  return { text, inputTokens: usage?.input_tokens ?? 0, outputTokens: usage?.output_tokens ?? 0 };
}

async function callGoogle(body: Body, signal: AbortSignal): Promise<ChatResult> {
  const base = resolveBaseUrl(body.provider, body.baseUrl);
  const { system, rest } = splitSystem(body.messages);
  const url = `${base}/models/${encodeURIComponent(body.model)}:generateContent?key=${encodeURIComponent(body.apiKey ?? "")}`;
  const payload = await postJson(
    url,
    {},
    {
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents: rest.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      generationConfig: {
        temperature: body.temperature ?? 0.4,
        maxOutputTokens: body.maxTokens ?? 1200,
      },
    },
    signal,
  );
  const candidates = payload.candidates as
    | { content?: { parts?: { text?: string }[] } }[]
    | undefined;
  const text = (candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
  if (!text) throw new ProviderError("request", "빈 응답입니다(모델명·키를 확인하세요)", 200);
  const usage = payload.usageMetadata as { promptTokenCount?: number; candidatesTokenCount?: number } | undefined;
  return { text, inputTokens: usage?.promptTokenCount ?? 0, outputTokens: usage?.candidatesTokenCount ?? 0 };
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: { code: "request", message: "JSON 본문이 올바르지 않습니다" } }, { status: 400 });
  }

  if (!body?.provider || !Array.isArray(body.messages)) {
    return NextResponse.json({ error: { code: "request", message: "provider 와 messages 가 필요합니다" } }, { status: 400 });
  }
  if (body.provider === "demo" || body.provider === "manual_bridge") {
    return NextResponse.json(
      { error: { code: "request", message: "데모·수동 브릿지는 서버 호출을 쓰지 않습니다" } },
      { status: 400 },
    );
  }
  if (!body.model) {
    return NextResponse.json({ error: { code: "request", message: "모델명이 비어 있습니다" } }, { status: 400 });
  }
  const apiKey = resolveApiKey(body.provider, body.apiKey);
  if (body.provider !== "ollama" && !apiKey) {
    return NextResponse.json(
      { error: { code: "auth", message: "API 키가 없습니다(봇 설정 또는 서버 환경변수 MURI_..._API_KEY)" } },
      { status: 401 },
    );
  }
  body = { ...body, apiKey: apiKey ?? "" };
  const base = resolveBaseUrl(body.provider, body.baseUrl);
  if (!isAllowedBaseUrl(base)) {
    return NextResponse.json(
      { error: { code: "request", message: "허용되지 않은 주소입니다(https 또는 로컬/사설망만)" } },
      { status: 400 },
    );
  }

  try {
    const result =
      body.provider === "anthropic"
        ? await callAnthropic(body, request.signal)
        : body.provider === "google"
          ? await callGoogle(body, request.signal)
          : await callOpenAICompatible(body, request.signal);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ProviderError) {
      return NextResponse.json(
        { error: { code: error.code, message: error.message.slice(0, 500) } },
        { status: error.status && error.status >= 400 ? error.status : 502 },
      );
    }
    return NextResponse.json(
      { error: { code: "network", message: error instanceof Error ? error.message : "알 수 없는 오류" } },
      { status: 502 },
    );
  }
}
