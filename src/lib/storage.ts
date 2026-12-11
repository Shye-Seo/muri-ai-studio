import { uid } from "./ids";
import { ROLE_ORDER, roleDef } from "./roles";
import { providerPreset } from "./providers";
import type { AppState, BotConfig, Room, RoleId } from "./types";

export const STORAGE_KEY = "muri.state.v1";

export function createBot(role: RoleId): BotConfig {
  const def = roleDef(role);
  return {
    id: `bot-${role}`,
    role,
    name: def.defaultName,
    provider: "demo",
    model: "muri-demo-1",
    apiKey: "",
    temperature: role === "ops" ? 0.1 : 0.4,
    maxTokens: role === "ops" ? 600 : 1400,
    systemPrompt: def.defaultPrompt,
    muted: false,
  };
}

export function createRoom(title?: string, goal?: string): Room {
  const now = new Date().toISOString();
  return {
    id: uid("room"),
    title: title ?? "새 방",
    goal: goal ?? "",
    createdAt: now,
    rules: { maxTurns: 12, maxConsecutive: 2, maxCostUsd: 3, mode: "mention" },
    state: "idle",
    turn: 0,
    costUsd: 0,
    messages: [],
    artifacts: [],
    fileEvents: [],
    tasks: [],
    consecutive: {},
    pendingMentions: [],
    reviewedPaths: [],
    reviewAttempts: {},
    stoppedCount: 0,
    manualQueue: [],
    nextHint: undefined,
  };
}

export function createDefaultState(): AppState {
  const room = createRoom("리뷰 리뉴얼 · 1차 구현", "리뷰 요약 + 구매 흐름 정리");
  return {
    schema: 1,
    activeRoomId: room.id,
    bots: ROLE_ORDER.map(createBot),
    rooms: [room],
    settings: { showDemoHints: true, defaultProvider: "demo" },
    savedAt: new Date().toISOString(),
  };
}

function normalizeBot(raw: Partial<BotConfig>, role: RoleId): BotConfig {
  const base = createBot(role);
  const provider = raw.provider && providerPreset(raw.provider) ? raw.provider : base.provider;
  return {
    ...base,
    ...raw,
    id: raw.id ?? base.id,
    role,
    name: raw.name?.trim() || base.name,
    provider,
    model: raw.model || providerPreset(provider).models[0] || base.model,
    apiKey: typeof raw.apiKey === "string" ? raw.apiKey : "",
    temperature: typeof raw.temperature === "number" ? raw.temperature : base.temperature,
    maxTokens: typeof raw.maxTokens === "number" ? raw.maxTokens : base.maxTokens,
    systemPrompt: raw.systemPrompt || base.systemPrompt,
    muted: Boolean(raw.muted),
  };
}

/** 저장된 JSON 이 오래됐거나 일부만 있어도 열리도록 최소 보정한다. */
export function normalizeState(raw: unknown): AppState {
  const fallback = createDefaultState();
  if (!raw || typeof raw !== "object") return fallback;
  const state = raw as Partial<AppState>;
  if (!Array.isArray(state.rooms) || !Array.isArray(state.bots)) return fallback;

  const bots = ROLE_ORDER.map((role) => {
    const found = state.bots?.find((b) => b.role === role);
    return normalizeBot(found ?? {}, role);
  });

  const rooms = state.rooms
    .filter((r): r is Room => Boolean(r) && typeof r === "object" && typeof r.id === "string")
    .map<Room>((r) => {
      const base = createRoom(r.title, r.goal);
      return {
        ...base,
        ...r,
        rules: { ...base.rules, ...(r.rules ?? {}) },
        messages: Array.isArray(r.messages) ? r.messages : [],
        artifacts: Array.isArray(r.artifacts) ? r.artifacts : [],
        fileEvents: Array.isArray(r.fileEvents) ? r.fileEvents : [],
        tasks: Array.isArray(r.tasks) ? r.tasks : [],
        pendingMentions: Array.isArray(r.pendingMentions) ? r.pendingMentions : [],
        reviewedPaths: Array.isArray(r.reviewedPaths) ? r.reviewedPaths : [],
        reviewAttempts: r.reviewAttempts ?? {},
        consecutive: r.consecutive ?? {},
        manualQueue: Array.isArray(r.manualQueue) ? r.manualQueue : [],
        state: r.state === "running" ? "paused" : (r.state ?? "idle"),
      };
    });

  if (!rooms.length) rooms.push(createRoom());

  return {
    schema: 1,
    activeRoomId: rooms.some((r) => r.id === state.activeRoomId) ? (state.activeRoomId as string) : rooms[0].id,
    bots,
    rooms,
    settings: { ...fallback.settings, ...(state.settings ?? {}) },
    savedAt: new Date().toISOString(),
  };
}

export function serializeState(state: AppState): string {
  return JSON.stringify(state, null, 2);
}

export function parseImportedState(text: string): { ok: true; state: AppState } | { ok: false; error: string } {
  try {
    const raw = JSON.parse(text) as unknown;
    if (!raw || typeof raw !== "object") return { ok: false, error: "JSON 객체가 아닙니다." };
    const candidate = raw as Partial<AppState>;
    if (!Array.isArray(candidate.rooms)) return { ok: false, error: "rooms 배열이 없습니다." };
    if (!Array.isArray(candidate.bots)) return { ok: false, error: "bots 배열이 없습니다." };
    return { ok: true, state: normalizeState(raw) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "JSON 해석 실패" };
  }
}

export function loadState(): AppState {
  if (typeof window === "undefined") return createDefaultState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    return normalizeState(JSON.parse(raw));
  } catch {
    return createDefaultState();
  }
}

export function saveState(state: AppState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, savedAt: new Date().toISOString() }));
  } catch {
    // 저장 공간 초과 등은 조용히 넘기지 않고 화면 배너로 알린다(engine 이 콜백으로 처리)
  }
}
