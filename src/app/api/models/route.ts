import { NextResponse } from "next/server";
import { isAllowedBaseUrl, resolveBaseUrl } from "@/lib/providers";
import { resolveApiKey } from "@/lib/server-keys";
import type { ProviderId } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 제공자에서 실제 모델 목록을 읽어온다(하드코딩된 프리셋이 낡지 않게). 실패하면 프리셋을 쓰라고 알려준다. */
export async function POST(request: Request) {
  const { provider, apiKey: bodyKey, baseUrl } = (await request.json()) as {
    provider: ProviderId;
    apiKey?: string;
    baseUrl?: string;
  };
  const apiKey = resolveApiKey(provider, bodyKey);
  if (!provider || provider === "demo" || provider === "manual_bridge") {
    return NextResponse.json({ models: [] });
  }
  const base = resolveBaseUrl(provider, baseUrl);
  if (!isAllowedBaseUrl(base)) {
    return NextResponse.json({ error: "허용되지 않은 주소입니다" }, { status: 400 });
  }

  try {
    if (provider === "anthropic") {
      const res = await fetch(`${base}/models?limit=40`, {
        headers: { "x-api-key": apiKey ?? "", "anthropic-version": "2023-06-01" },
        cache: "no-store",
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { data?: { id: string }[] };
      return NextResponse.json({ models: (data.data ?? []).map((m) => m.id) });
    }

    if (provider === "google") {
      const res = await fetch(`${base}/models?key=${encodeURIComponent(apiKey ?? "")}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
      const models = (data.models ?? [])
        .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, ""));
      return NextResponse.json({ models });
    }

    const res = await fetch(`${base}/models`, {
      headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
      cache: "no-store",
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { data?: { id: string }[] };
    return NextResponse.json({ models: (data.data ?? []).map((m) => m.id).slice(0, 80) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "모델 목록을 읽지 못했습니다" },
      { status: 502 },
    );
  }
}
