import { describe, expect, it } from "vitest";
import { PROVIDER_PRESETS, estimateCost, isAllowedBaseUrl, maskKey, providerPreset, resolveBaseUrl } from "@/lib/providers";

describe("무료 제공자 프리셋", () => {
  it("Gemini·Groq·OpenRouter·Ollama 가 무료 프리셋으로 있다", () => {
    const ids = PROVIDER_PRESETS.filter((p) => p.free).map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(["google", "groq", "openrouter", "ollama"]));
  });

  it("Groq·OpenRouter·Ollama 는 OpenAI 호환 주소를 쓴다", () => {
    expect(providerPreset("groq").baseUrl).toBe("https://api.groq.com/openai/v1");
    expect(providerPreset("openrouter").baseUrl).toBe("https://openrouter.ai/api/v1");
    expect(providerPreset("ollama").baseUrl).toBe("http://localhost:11434/v1");
  });

  it("OpenRouter 프리셋 모델은 :free 로 끝난다", () => {
    const models = providerPreset("openrouter").models;
    expect(models.length).toBeGreaterThan(0);
    expect(models.every((m) => m.endsWith(":free"))).toBe(true);
  });

  it("수동 브릿지는 피클·뮤즈를 소스로 가진다", () => {
    const p = providerPreset("manual_bridge");
    expect(p.manualSources).toContain("피클");
    expect(p.manualSources).toContain("뮤즈");
    expect(p.needsKey).toBe(false);
  });

  it("데모는 키가 필요 없다", () => {
    expect(providerPreset("demo").needsKey).toBe(false);
  });
});

describe("주소 허용 범위(서버 프록시 보호)", () => {
  it("https 는 허용", () => {
    expect(isAllowedBaseUrl("https://api.groq.com/openai/v1")).toBe(true);
  });
  it("로컬·사설망 http 는 허용(Ollama)", () => {
    expect(isAllowedBaseUrl("http://localhost:11434/v1")).toBe(true);
    expect(isAllowedBaseUrl("http://192.168.0.12:11434/v1")).toBe(true);
  });
  it("외부 http 는 거부", () => {
    expect(isAllowedBaseUrl("http://example.com/v1")).toBe(false);
    expect(isAllowedBaseUrl("file:///etc/passwd")).toBe(false);
  });
});

describe("키 마스킹·비용", () => {
  it("끝 4자리만 보여준다", () => {
    expect(maskKey("sk-abcdefghijklmnop1234")).toBe("sk-a••••1234");
    expect(maskKey("")).toBe("키 없음");
  });
  it("무료 모델은 비용 0", () => {
    expect(estimateCost("deepseek/deepseek-chat-v3-0324:free", 1000, 1000)).toBe(0);
    expect(estimateCost("muri-demo-1", 1000, 1000)).toBe(0);
  });
  it("유료 모델은 입력·출력 단가로 계산한다", () => {
    expect(estimateCost("gpt-4.1", 1_000_000, 0)).toBeCloseTo(2, 5);
  });
  it("주소 끝 슬래시를 정리한다", () => {
    expect(resolveBaseUrl("groq")).toBe("https://api.groq.com/openai/v1");
    expect(resolveBaseUrl("custom", "https://x.dev/v1///")).toBe("https://x.dev/v1");
  });
});
