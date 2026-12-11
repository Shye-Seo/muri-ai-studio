import { ROLE_ORDER, roleDef } from "./roles";
import type { Artifact, BotConfig, ReviewResult, Room, RoleId } from "./types";

export function availableBots(bots: BotConfig[]): BotConfig[] {
  return bots.filter((b) => !b.muted);
}

export function botForRole(bots: BotConfig[], role: RoleId): BotConfig | undefined {
  return bots.find((b) => b.role === role && !b.muted);
}

export interface BotDecision {
  kind: "bot";
  role: RoleId;
  reason: string;
}

export type Decision = BotDecision | { kind: "end"; reason: string };

/**
 * 다음 발언자 결정 — 멘션 우선 → 직전 봇의 지목 → 라운드 순서.
 * 경영(biz)은 상시 발언하지 않고 기획 확정·완료 직전에만 부른다.
 */
export function decideNext(opts: {
  room: Room;
  bots: BotConfig[];
  declaredNext?: RoleId | null;
}): Decision {
  const { room, bots, declaredNext } = opts;
  const usable = (role: RoleId) => Boolean(botForRole(bots, role));
  const overConsecutive = (role: RoleId) => (room.consecutive[role] ?? 0) >= room.rules.maxConsecutive;

  const pending = room.pendingMentions.find((r) => usable(r));
  if (pending) return { kind: "bot", role: pending, reason: "사용자 지목(@멘션)" };

  if (declaredNext && usable(declaredNext)) {
    if (declaredNext === room.lastSpeaker && overConsecutive(declaredNext)) {
      // 자기 지목으로 독백하는 것 방지
    } else if (declaredNext === "biz" && !shouldInviteBiz(room)) {
      // 경영은 게이트에서만
    } else {
      return { kind: "bot", role: declaredNext, reason: "직전 봇이 지목" };
    }
  }

  const start = room.lastSpeaker ? ROLE_ORDER.indexOf(room.lastSpeaker) : -1;
  for (let i = 1; i <= ROLE_ORDER.length; i += 1) {
    const role = ROLE_ORDER[(start + i) % ROLE_ORDER.length];
    if (!usable(role)) continue;
    if (overConsecutive(role) && role === room.lastSpeaker) continue;
    if (role === "biz" && !shouldInviteBiz(room)) continue;
    return { kind: "bot", role, reason: "라운드 순서" };
  }

  return { kind: "end", reason: "발언할 봇이 없습니다" };
}

/** 경영·영업은 기획이 확정된 뒤 1회, 그리고 완료 직전 1회만 */
export function shouldInviteBiz(room: Room): boolean {
  const bizSpoke = room.messages.some((m) => m.role === "biz" && m.author === "bot");
  const specReady = room.artifacts.some((a) => a.kind === "spec" || a.kind === "quote");
  if (!specReady) return false;
  if (!bizSpoke) return true;
  const passed = room.artifacts.filter((a) => a.reviewState === "pass").length;
  return passed >= 3 && !room.messages.some((m) => m.role === "biz" && m.turn >= room.turn - 1);
}

/** 개발·화면 산출물이 새로 나오면 1차 검수 대상 */
export function needsReview(role: RoleId, created: Artifact[]): boolean {
  if (role === "ops") return false;
  return created.some((a) => ["code", "design", "api", "schema"].includes(a.kind));
}

/** 자기 검수 금지 — 운영담당 산출물은 기획담당이 검수 */
export function reviewerRole(authorRole: RoleId): RoleId {
  return authorRole === "ops" ? "plan" : "ops";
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
  return roleDef(role).defaultName;
}
