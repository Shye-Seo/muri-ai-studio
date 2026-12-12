import { uid } from "./ids";
import {
  DEFAULT_ROLES,
  MAX_ROLES,
  MIN_ROLES,
  ROLE_ORDER,
  botFromRole,
  newRoleDraft,
  normalizeReviewer,
  roleDef,
} from "./roles";
import { providerPreset } from "./providers";
import type { AppState, BotConfig, Room, RoleId } from "./types";

export const STORAGE_KEY = "muri.state.v1";

const HEX = /^#[0-9a-fA-F]{6}$/;

export function createBot(role: RoleId): BotConfig {
  return botFromRole(roleDef(role));
}

/** 역할을 하나 추가한다 — 색·이름 자리는 비워 두고 바로 고칠 수 있게 한다 */
export function createRoleBot(bots: BotConfig[], overrides: Partial<BotConfig> = {}): BotConfig {
  const draft = newRoleDraft(bots);
  return {
    ...botFromRole(
      { ...DEFAULT_ROLES[0], ...draft, defaultPrompt: draft.systemPrompt, defaultName: draft.name, builtin: false, reviewer: false },
      { color: draft.color, soft: draft.soft },
    ),
    ...overrides,
    id: overrides.id ?? `bot-${draft.role}`,
    role: overrides.role ?? draft.role,
    builtin: false,
    reviewer: Boolean(overrides.reviewer),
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
    bots: DEFAULT_ROLES.map((def) => botFromRole(def)),
    rooms: [room],
    settings: { showDemoHints: true, defaultProvider: "demo" },
    savedAt: new Date().toISOString(),
  };
}

function normalizeProvider(raw: Partial<BotConfig>, base: BotConfig): BotConfig["provider"] {
  return raw.provider && providerPreset(raw.provider) ? raw.provider : base.provider;
}

function commonFields(raw: Partial<BotConfig>, base: BotConfig, role: RoleId): BotConfig {
  const provider = normalizeProvider(raw, base);
  return {
    ...base,
    ...raw,
    id: raw.id ?? base.id,
    role,
    name: raw.name?.trim() || base.name,
    label: raw.label?.trim() || base.label,
    short: raw.short?.trim() || base.short,
    emoji: (raw.emoji ?? "").trim() || base.emoji,
    color: typeof raw.color === "string" && HEX.test(raw.color) ? raw.color : base.color,
    soft: typeof raw.soft === "string" && HEX.test(raw.soft) ? raw.soft : base.soft,
    summary: typeof raw.summary === "string" ? raw.summary : base.summary,
    builtin: base.builtin,
    builtinDefaultName: base.builtinDefaultName ?? base.name,
    provider,
    model: raw.model || providerPreset(provider).models[0] || base.model,
    apiKey: typeof raw.apiKey === "string" ? raw.apiKey : "",
    temperature: typeof raw.temperature === "number" ? raw.temperature : base.temperature,
    maxTokens: typeof raw.maxTokens === "number" ? raw.maxTokens : base.maxTokens,
    systemPrompt: raw.systemPrompt || base.systemPrompt,
    muted: Boolean(raw.muted),
    reviewer: Boolean(raw.reviewer),
  };
}

/** 옛 저장본(5역할 고정) — 역할 id 로 기본 자리를 되살린다 */
function normalizeLegacyBot(raw: Partial<BotConfig>, role: RoleId): BotConfig {
  return commonFields(raw, botFromRole(roleDef(role)), role);
}

/** 새 저장본 — 저장된 개수·순서를 그대로 살린다 */
function normalizeSavedBot(raw: Partial<BotConfig>, index: number): BotConfig {
  const role = typeof raw.role === "string" && raw.role.trim() ? raw.role.trim() : `role_${index + 1}`;
  const builtin = DEFAULT_ROLES.find((def) => def.id === role);
  const base = builtin ? botFromRole(builtin) : createRoleBot(DEFAULT_ROLES.map((d) => botFromRole(d)), { role });
  return commonFields(raw, base, role);
}

/** 역할 id·개수를 안전 범위로 맞춘다 */
export function normalizeBots(raw: unknown): BotConfig[] {
  const list = Array.isArray(raw) ? (raw as Partial<BotConfig>[]).filter((b) => b && typeof b === "object") : [];
  const isLegacy = list.length > 0 && list.every((b) => typeof b.label !== "string");
  let bots = isLegacy
    ? ROLE_ORDER.map((role) => normalizeLegacyBot(list.find((b) => b.role === role) ?? {}, role))
    : list.map(normalizeSavedBot);

  if (!bots.length) bots = DEFAULT_ROLES.map((def) => botFromRole(def));

  // 개수 상한
  if (bots.length > MAX_ROLES) bots = bots.slice(0, MAX_ROLES);

  // 역할 id 중복 제거
  const seen = new Set<RoleId>();
  bots.forEach((bot, i) => {
    if (seen.has(bot.role)) bot.role = `role_dup_${i}`;
    seen.add(bot.role);
    if (!bot.id || bots.some((other) => other !== bot && other.id === bot.id)) bot.id = `bot-${bot.role}`;
  });

  // 개수 하한 — 모자라면 기본 역할에서 채운다
  if (bots.length < MIN_ROLES) {
    for (const def of DEFAULT_ROLES) {
      if (bots.length >= MIN_ROLES) break;
      if (bots.some((b) => b.role === def.id)) continue;
      bots.push(botFromRole(def));
    }
  }

  normalizeReviewer(bots);
  return bots;
}

/** 방이 사라진 역할을 계속 지목하지 않게 정리한다 */
export function sanitizeRoomRoles(room: Room, bots: BotConfig[]): Room {
  const roles = new Set(bots.map((b) => b.role));
  room.pendingMentions = (room.pendingMentions ?? []).filter((r) => roles.has(r));
  room.manualQueue = (room.manualQueue ?? []).filter((r) => roles.has(r));
  if (room.lastSpeaker && !roles.has(room.lastSpeaker)) room.lastSpeaker = undefined;
  if (room.nextHint && !roles.has(room.nextHint)) room.nextHint = null;
  const consecutive: Record<string, number> = {};
  Object.entries(room.consecutive ?? {}).forEach(([role, n]) => {
    if (roles.has(role) && typeof n === "number") consecutive[role] = n;
  });
  room.consecutive = consecutive;
  room.tasks = (room.tasks ?? []).map((t) => (t.role && roles.has(t.role) ? t : { ...t, role: undefined }));
  return room;
}

/** 저장된 JSON 이 오래됐거나 일부만 있어도 열리도록 최소 보정한다. */
export function normalizeState(raw: unknown): AppState {
  const fallback = createDefaultState();
  if (!raw || typeof raw !== "object") return fallback;
  const state = raw as Partial<AppState>;
  if (!Array.isArray(state.rooms) || !Array.isArray(state.bots)) return fallback;

  const bots = normalizeBots(state.bots);

  const rooms = state.rooms
    .filter((r): r is Room => Boolean(r) && typeof r === "object" && typeof r.id === "string")
    .map<Room>((r) => {
      const base = createRoom(r.title, r.goal);
      return sanitizeRoomRoles(
        {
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
        },
        bots,
      );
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
