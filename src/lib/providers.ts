import type { ProviderId } from "./types";

export interface ProviderPreset {
  id: ProviderId;
  label: string;
  short: string;
  /** 화면 배지 문구 */
  tag: string;
  free: boolean;
  needsKey: boolean;
  baseUrl: string;
  models: string[];
  note: string;
  docs?: string;
  manualSources?: string[];
}

/**
 * 무료로 바로 쓸 수 있는 경로를 위쪽에 둔다.
 * 모델명은 프리셋일 뿐이고 봇 설정에서 직접 고칠 수 있다(신모델은 손으로 추가).
 */
export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "demo",
    label: "데모 시뮬레이션",
    short: "데모",
    tag: "무료 · 키 없이 바로",
    free: true,
    needsKey: false,
    baseUrl: "",
    models: ["muri-demo-1"],
    note: "인터넷·키 없이 앱 전체 흐름을 연습합니다. 실제 모델 답은 아닙니다.",
  },
  {
    id: "google",
    label: "Google Gemini (무료 티어)",
    short: "Gemini",
    tag: "무료 티어",
    free: true,
    needsKey: true,
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    models: ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro", "gemini-2.0-flash"],
    note: "AI Studio(aistudio.google.com/apikey)에서 키를 무료로 발급. 무료 한도가 낮아 봇 5개를 동시에 돌리면 429가 납니다.",
    docs: "https://aistudio.google.com/apikey",
  },
  {
    id: "groq",
    label: "Groq (무료 · OpenAI 호환)",
    short: "Groq",
    tag: "무료",
    free: true,
    needsKey: true,
    baseUrl: "https://api.groq.com/openai/v1",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "openai/gpt-oss-120b", "qwen/qwen3-32b"],
    note: "console.groq.com 에서 무료 키 발급. 응답이 매우 빠르고 OpenAI 형식 그대로라 봇 5개 돌리기에 가장 편합니다.",
    docs: "https://console.groq.com/keys",
  },
  {
    id: "openrouter",
    label: "OpenRouter (무료 :free 모델)",
    short: "OpenRouter",
    tag: "무료 모델",
    free: true,
    needsKey: true,
    baseUrl: "https://openrouter.ai/api/v1",
    models: [
      "deepseek/deepseek-chat-v3-0324:free",
      "meta-llama/llama-3.3-70b-instruct:free",
      "google/gemma-3-27b-it:free",
      "qwen/qwen3-235b-a22b:free",
    ],
    note: "openrouter.ai/keys 에서 키 발급. 모델 이름 끝에 :free 가 붙은 것만 무료입니다(무료는 하루 호출 수 제한).",
    docs: "https://openrouter.ai/keys",
  },
  {
    id: "ollama",
    label: "로컬 Ollama (내 PC · 완전 무료)",
    short: "Ollama",
    tag: "로컬 무료",
    free: true,
    needsKey: false,
    baseUrl: "http://localhost:11434/v1",
    models: ["llama3.2", "qwen2.5", "gemma3", "mistral"],
    note: "내 컴퓨터에서 ollama serve 를 켜두면 키 없이 동작합니다. 폰에서 접속할 때는 주소를 http://<PC의 IP>:11434/v1 로 바꾸세요.",
    docs: "https://ollama.com/download",
  },
  {
    id: "openai",
    label: "OpenAI",
    short: "OpenAI",
    tag: "유료",
    free: false,
    needsKey: true,
    baseUrl: "https://api.openai.com/v1",
    models: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o-mini", "o4-mini"],
    note: "platform.openai.com 에서 키 발급. 크레딧을 미리 충전해야 합니다.",
    docs: "https://platform.openai.com/api-keys",
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    short: "Claude",
    tag: "유료",
    free: false,
    needsKey: true,
    baseUrl: "https://api.anthropic.com/v1",
    models: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-opus-4-1"],
    note: "console.anthropic.com 에서 키 발급. 검수·리뷰 역할에 강합니다.",
    docs: "https://console.anthropic.com/settings/keys",
  },
  {
    id: "custom",
    label: "Custom (OpenAI 호환 주소 직접 입력)",
    short: "Custom",
    tag: "직접 입력",
    free: false,
    needsKey: true,
    baseUrl: "",
    models: ["gpt-4o-mini"],
    note: "Together·Fireworks·vLLM·LM Studio 등 OpenAI 형식이면 무엇이든 붙습니다. 주소는 .../v1 까지 넣으세요.",
  },
  {
    id: "manual_bridge",
    label: "수동 브릿지 (피클·뮤즈 등 직접 복붙)",
    short: "수동 브릿지",
    tag: "무료 · 바통 터치",
    free: true,
    needsKey: false,
    baseUrl: "",
    models: ["피클", "뮤즈", "ChatGPT 웹", "Claude 웹", "직접 입력"],
    manualSources: ["피클", "뮤즈", "ChatGPT 웹", "Claude 웹", "직접 입력"],
    note: "공개 API가 없는 앱(피클·뮤즈 등)을 봇 자리에 앉힙니다. 이 봇 차례가 되면 앱이 멈추고, 복사한 질문을 그 앱에 붙여넣어 받은 답을 다시 붙여넣으면 그 봇의 말로 기록됩니다.",
  },
];

export function providerPreset(id: ProviderId): ProviderPreset {
  return PROVIDER_PRESETS.find((p) => p.id === id) ?? PROVIDER_PRESETS[0];
}

export function isFreeProvider(id: ProviderId): boolean {
  return providerPreset(id).free;
}

/** 화면에 보여줄 연결 배지: 직접 / 대체 / 브릿지 대기 / 데모 */
export function providerBadge(id: ProviderId): { text: string; tone: "green" | "blue" | "gray" | "amber" } {
  switch (id) {
    case "demo":
      return { text: "데모", tone: "gray" };
    case "manual_bridge":
      return { text: "브릿지 대기", tone: "amber" };
    case "google":
    case "groq":
    case "openrouter":
    case "ollama":
      return { text: "무료 연결", tone: "green" };
    default:
      return { text: "직접 연결", tone: "green" };
  }
}

export function maskKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return "키 없음";
  if (trimmed.length <= 8) return "••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function resolveBaseUrl(provider: ProviderId, override?: string): string {
  const preset = providerPreset(provider);
  const raw = (override || preset.baseUrl).trim();
  return raw.replace(/\/+$/, "");
}

/**
 * 서버가 대신 요청을 보내는 주소라서 아무 데나 열어주면 안 된다.
 * https 는 허용, http 는 로컬/사설망(Ollama)만 허용.
 */
export function isAllowedBaseUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  if (url.protocol !== "http:") return false;
  const host = url.hostname;
  if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "::1") return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  return host.endsWith(".local");
}

/** 모델별 100만 토큰 단가(USD). 모르는 모델은 보수적으로 잡는다. */
const PRICES: { match: RegExp; in: number; out: number }[] = [
  { match: /gpt-4\.1-mini/, in: 0.4, out: 1.6 },
  { match: /gpt-4\.1/, in: 2, out: 8 },
  { match: /gpt-4o-mini/, in: 0.15, out: 0.6 },
  { match: /o4-mini/, in: 1.1, out: 4.4 },
  { match: /claude-opus/, in: 15, out: 75 },
  { match: /claude-sonnet/, in: 3, out: 15 },
  { match: /claude-haiku/, in: 1, out: 5 },
  { match: /gemini-2\.5-pro/, in: 1.25, out: 10 },
  { match: /gemini-2\.5-flash/, in: 0.3, out: 2.5 },
  { match: /gemini-2\.0-flash/, in: 0.1, out: 0.4 },
  { match: /:free$/, in: 0, out: 0 },
  { match: /llama|gemma|qwen|deepseek|mistral|gpt-oss/i, in: 0, out: 0 },
  { match: /demo/, in: 0, out: 0 },
];

export function priceFor(model: string): { in: number; out: number } {
  const found = PRICES.find((p) => p.match.test(model));
  return found ? { in: found.in, out: found.out } : { in: 0.5, out: 2 };
}

export function estimateCost(model: string, inputTokens: number, outputTokens: number): number {
  const p = priceFor(model);
  return (inputTokens / 1_000_000) * p.in + (outputTokens / 1_000_000) * p.out;
}

export function estimateTokens(text: string): number {
  // 한국어는 글자당 토큰이 더 많다. 보수적으로 2.2글자≈1토큰.
  return Math.max(1, Math.round(text.length / 2.2));
}
