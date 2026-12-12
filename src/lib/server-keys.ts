import type { ProviderId } from "./types";

/**
 * 서버(Vercel)에 키를 한 번만 넣어두고, 브라우저에서는 키를 비워 두는 방식.
 * 봇 설정에 키를 넣으면 그 키가 먼저 쓰이고, 비어 있을 때만 서버 환경변수를 쓴다.
 */
export const PROVIDER_KEY_ENV: Partial<Record<ProviderId, string>> = {
  google: "MURI_GOOGLE_API_KEY",
  groq: "MURI_GROQ_API_KEY",
  openrouter: "MURI_OPENROUTER_API_KEY",
  openai: "MURI_OPENAI_API_KEY",
  anthropic: "MURI_ANTHROPIC_API_KEY",
  custom: "MURI_CUSTOM_API_KEY",
};

export function envKeyFor(provider: ProviderId): string | undefined {
  const name = PROVIDER_KEY_ENV[provider];
  if (!name) return undefined;
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

/** 봇 설정 키 → 서버 환경변수 순서로 실제 쓸 키를 고른다 */
export function resolveApiKey(provider: ProviderId, bodyKey?: string): string | undefined {
  const fromBody = bodyKey && bodyKey.trim() ? bodyKey.trim() : undefined;
  return fromBody ?? envKeyFor(provider);
}

export function serverKeyProviders(): ProviderId[] {
  return (Object.keys(PROVIDER_KEY_ENV) as ProviderId[]).filter((p) => Boolean(envKeyFor(p)));
}
