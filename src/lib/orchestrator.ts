import { roleDef } from "./roles";
import type { Artifact, BotConfig, ReviewResult, Room, RoleId } from "./types";

export function availableBots(bots: BotConfig[]): BotConfig[] {
  return bots.filter((b) => !b.muted);
}

export function botForRole(bots: BotConfig[], role: RoleId): BotConfig | undefined {
  return bots.find((b) => b.role === role && !b.muted);
}

/** 역할 순서 = 봇 배열 순서(사용자가 역할 관리에서 위/아래로 바꾼다) */
export function roleOrder(bots: BotConfig[]): RoleId[] {
  return bots.map((b) => b.role);
}

/** 기획 확정 뒤에만 부르는 게이트 역할 — 기본 5역할에서는 경영(biz) */
export function gateRoleOf(bots: BotConfig[]): RoleId | null {
  return bots.find((b) => b.role === "biz")?.role ?? null;
}

export function reviewerRoleOf(bots: BotConfig[]): RoleId | null {
  return bots.find((b) => b.reviewer)?.role ?? null;
}

/** 이번 라운드(마지막 사용자 지시 이후) 시작 위치 */
function roundStartIndex(room: Room): number {
  for (let i = room.messages.length - 1; i >= 0; i -= 1) {
    if (room.messages[i].author === "user") return i;
  }
  return 0;
}

/** 이번 라운드에 아직 말하지 않은 역할 — 검수 담당에게 넘기기 전에 먼저 부른다 */
export function unspokenRoles(room: Room, bots: BotConfig[]): RoleId[] {
  const start = roundStartIndex(room);
  const spoke = new Set(
    room.messages
      .slice(start)
      .filter((m) => m.author === "bot" && m.kind === "chat")
      .map((m) => m.role),
  );
  const reviewer = reviewerRoleOf(bots);
  const gate = gateRoleOf(bots);
  return bots
    .filter((b) => !b.muted && b.role !== reviewer && b.role !== gate && !spoke.has(b.role))
    .map((b) => b.role);
}

export interface BotDecision {
  kind: "bot";
  role: RoleId;
  reason: string;
}

export type Decision = BotDecision | { kind: "end"; reason: string };

/**
 * 다음 발언자 결정 — 멘션 우선 → 직전 봇의 지목 → 라운드 순서.
 * 게이트 역할(경영)은 상시 발언하지 않고 기획 확정·완료 직전에만 부른다.
 */
export function decideNext(opts: {
  room: Room;
  bots: BotConfig[];
  declaredNext?: RoleId | null;
  order?: RoleId[];
}): Decision {
  const { room, bots, declaredNext } = opts;
  const order = opts.order ?? roleOrder(bots);
  const usable = (role: RoleId) => Boolean(botForRole(bots, role));
  const overConsecutive = (role: RoleId) => (room.consecutive[role] ?? 0) >= room.rules.maxConsecutive;
  const gate = gateRoleOf(bots);

  const pending = room.pendingMentions.find((r) => usable(r));
  if (pending) return { kind: "bot", role: pending, reason: "사용자 지목(@멘션)" };

  if (declaredNext && usable(declaredNext)) {
    // 검수 담당에게 넘기기 전에, 이번 라운드에 아직 말하지 않은 역할을 먼저 부른다
    if (reviewerRoleOf(bots) === declaredNext) {
      const waiting = unspokenRoles(room, bots).find((r) => r !== room.lastSpeaker || !overConsecutive(r));
      if (waiting) return { kind: "bot", role: waiting, reason: "이번 라운드에 아직 말하지 않은 역할" };
    }
    if (declaredNext === room.lastSpeaker && overConsecutive(declaredNext)) {
      // 자기 지목으로 독백하는 것 방지
    } else if (gate && declaredNext === gate && !shouldInviteBiz(room, gate)) {
      // 게이트 역할은 게이트에서만
    } else {
      return { kind: "bot", role: declaredNext, reason: "직전 봇이 지목" };
    }
  }

  const start = room.lastSpeaker ? order.indexOf(room.lastSpeaker) : -1;
  for (let i = 1; i <= order.length; i += 1) {
    const role = order[(start + i) % order.length];
    if (!usable(role)) continue;
    if (overConsecutive(role) && role === room.lastSpeaker) continue;
    if (gate && role === gate && !shouldInviteBiz(room, gate)) continue;
    return { kind: "bot", role, reason: "라운드 순서" };
  }

  return { kind: "end", reason: "발언할 봇이 없습니다" };
}

/** 경영·영업은 기획이 확정된 뒤 1회, 그리고 완료 직전 1회만 */
export function shouldInviteBiz(room: Room, gateRole: RoleId | null = "biz"): boolean {
  if (!gateRole) return false;
  const bizSpoke = room.messages.some((m) => m.role === gateRole && m.author === "bot");
  const specReady = room.artifacts.some((a) => a.kind === "spec" || a.kind === "quote");
  if (!specReady) return false;
  if (!bizSpoke) return true;
  const passed = room.artifacts.filter((a) => a.reviewState === "pass").length;
  return passed >= 3 && !room.messages.some((m) => m.role === gateRole && m.turn >= room.turn - 1);
}

/** 개발·화면 산출물이 새로 나오면 1차 검수 대상 (검수 담당 자신의 산출물은 제외) */
export function needsReview(role: RoleId, created: Artifact[], bots?: BotConfig[]): boolean {
  const reviewer = bots ? reviewerRoleOf(bots) : "ops";
  if (reviewer && role === reviewer) return false;
  return created.some((a) => ["code", "design", "api", "schema"].includes(a.kind));
}

/** 자기 검수 금지 — 검수 담당 산출물은 다른 역할이 맡는다 */
export function reviewerRole(authorRole: RoleId, bots?: BotConfig[]): RoleId | null {
  if (!bots || !bots.length) return authorRole === "ops" ? "plan" : "ops";
  const designated = reviewerRoleOf(bots);
  if (!designated) return null;
  if (designated !== authorRole) return designated;
  const other = bots.find((b) => b.role !== authorRole);
  return other ? other.role : null;
}

export function reviewTarget(created: Artifact[]): Artifact | undefined {
  const candidates = created.filter((a) => ["code", "design", "api", "schema"].includes(a.kind));
  if (!candidates.length) return undefined;
  return [...candidates].sort((a, b) => {
    const rank = (k: string) => (k === "design" || k === "code" ? 0 : 1);
    return rank(a.kind) - rank(b.kind);
  })[0];
}

export function taskSignature(room: Room): string {
  return room.tasks.map((t) => `${t.title}:${t.status}`).sort().join("|");
}

export function budgetPercent(room: Room): number {
  if (!room.rules.maxCostUsd) return 0;
  return Math.min(100, Math.round((room.costUsd / room.rules.maxCostUsd) * 100));
}

export function overBudget(room: Room): boolean {
  return room.costUsd >= room.rules.maxCostUsd;
}

/** 최근 답변 길이 기준 다음 턴 예상 비용(USD) */
export function estimateNextTurnCost(room: Room): number {
  const bots = room.messages.filter((m) => m.author === "bot").slice(-3);
  const avgChars = bots.length ? bots.reduce((s, m) => s + m.body.length, 0) / bots.length : 900;
  return Math.max(0.0001, (avgChars / 2.2 / 1_000_000) * 2 * 1.6 + 0.0002);
}

export function reviewCounts(artifacts: Artifact[]): { pass: number; conditional: number; fail: number } {
  return {
    pass: artifacts.filter((a) => a.reviewState === "pass").length,
    conditional: artifacts.filter((a) => a.reviewState === "conditional").length,
    fail: artifacts.filter((a) => a.reviewState === "fail").length,
  };
}

export function reviewBanner(review: ReviewResult): string {
  if (review.verdict === "PASS") return "1차 검수 통과";
  if (review.verdict === "CONDITIONAL") return "조건부 통과 · 수정 요구 1건";
  return "검수 반려 · 사람 호출";
}

export function roleName(role: RoleId): string {
  return roleDef(role).name;
}

/** 이름·직책명으로 역할 찾기 (봇 이름이 바뀌어도 @멘션·검수 대상이 맞게) */
export function resolveRole(bots: BotConfig[], value: string): RoleId | null {
  const v = value.trim().replace(/^@/, "");
  if (!v) return null;
  const byRole = bots.find((b) => b.role === v);
  if (byRole) return byRole.role;
  const byName = bots.find((b) => b.name === v);
  if (byName) return byName.role;
  const byLabel = bots.find((b) => b.label === v || b.short === v);
  if (byLabel) return byLabel.role;
  if (v === "전원" || v === "all" || v === "user" || v === "사람") return null;
  return null;
}
