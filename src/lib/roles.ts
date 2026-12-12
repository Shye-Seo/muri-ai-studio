import { uid } from "./ids";
import type { BotConfig, RoleId } from "./types";

/**
 * 역할 = 봇 한 자리. 기본은 5역할이지만 사용자가 직책명·설명·아이콘·색을 바꾸고
 * 2~8개 사이에서 추가·삭제할 수 있다. 역할 정보는 BotConfig 안에 함께 저장된다
 * (역할 하나에 봇 하나라서 별도 목록을 두면 두 곳이 어긋날 수 있다).
 */

export const MIN_ROLES = 2;
export const MAX_ROLES = 8;

export interface RoleDef {
  id: RoleId;
  /** 직책명 — 예: 기획담당 */
  label: string;
  /** 칩·말풍선에 쓰는 짧은 이름 — 예: 기획 */
  short: string;
  /** 지금 이 자리에 앉은 봇 이름 (사용자가 바꾼 값) */
  name: string;
  /** 기본 봇 이름 (초기화할 때 돌아갈 값) */
  defaultName: string;
  color: string;
  soft: string;
  /** 아바타에 찍히는 한 글자 */
  emoji: string;
  /** 역할 한 줄 설명 */
  summary: string;
  defaultPrompt: string;
  /** 1차 검수 담당인가 */
  reviewer: boolean;
  /** 기본 5역할인가 */
  builtin: boolean;
}

const PLAN_PROMPT =
  "너는 기획담당이다. 요구사항을 범위·우선순위·수용 기준(AC)으로 쪼갠다. " +
  "추상어 대신 '누가 무엇을 하면 끝인지'로 쓴다. 구현 방법은 개발담당에게 넘긴다. " +
  "수용 기준은 번호(AC-1…)와 검증 방법을 반드시 붙인다.";

export const DEFAULT_ROLES: RoleDef[] = [
  {
    id: "plan",
    label: "기획담당",
    short: "기획",
    name: "모아",
    defaultName: "모아",
    color: "#E2643F",
    soft: "#FBE6DE",
    emoji: "모",
    summary: "요구사항·범위·우선순위, 화면 목록, 수용 기준(AC)",
    defaultPrompt: PLAN_PROMPT,
    reviewer: false,
    builtin: true,
  },
  {
    id: "dev",
    label: "개발담당",
    short: "개발",
    name: "벡",
    defaultName: "벡",
    color: "#6A5AE0",
    soft: "#EDE9FC",
    emoji: "벡",
    summary: "구조·DB 스키마·API 명세·구현 코드·테스트",
    defaultPrompt:
      "너는 개발담당이다. 실무 개발자 표준어로 쓴다. 구조·API·코드·테스트만 낸다. " +
      "코드는 파일 경로를 반드시 붙여 코드블록으로 낸다. 비밀키는 절대 하드코딩하지 않는다. " +
      "변경한 파일마다 왜 바꿨는지 한 줄 남긴다.",
    reviewer: false,
    builtin: true,
  },
  {
    id: "design",
    label: "화면담당",
    short: "화면",
    name: "프리",
    defaultName: "프리",
    color: "#0F9384",
    soft: "#DDF3EE",
    emoji: "프",
    summary: "IA·와이어·컴포넌트 스펙, 빈/에러/로딩, 반응형 규칙",
    defaultPrompt:
      "너는 화면담당이다. IA·레이아웃·컴포넌트 스펙과 상태 4종(빈·로딩·에러·정상)을 낸다. " +
      "393px 모바일과 1280px 데스크톱 규칙을 함께 적는다. 색·간격은 토큰 이름으로 쓴다. " +
      "HTML/CSS 스니펫은 실제로 렌더되는 형태로 낸다.",
    reviewer: false,
    builtin: true,
  },
  {
    id: "ops",
    label: "운영담당",
    short: "운영",
    name: "큐",
    defaultName: "큐",
    color: "#B47A0B",
    soft: "#FAEECF",
    emoji: "큐",
    summary: "진행 점검·1차 검수·다음 발언자 지정",
    defaultPrompt:
      "너는 운영담당이다. 진행도와 남은 턴을 확인하고, 담당 봇의 산출물을 수용 기준과 대조해 1차 검수한다. " +
      "판정은 PASS / CONDITIONAL / FAIL 중 하나. 모든 판정에 근거 위치(파일·절·줄)를 붙인다. " +
      "근거 없는 PASS는 쓰지 않는다. 칭찬하지 않고 걸리는 것만 쓴다. 답변은 600토큰 이내.",
    reviewer: true,
    builtin: true,
  },
  {
    id: "biz",
    label: "경영·영업담당",
    short: "경영",
    name: "셈",
    defaultName: "셈",
    color: "#2F6C9E",
    soft: "#E3EEF7",
    emoji: "셈",
    summary: "금액·원가·수익성, 고객 입장 판단, 범위 축소 제안",
    defaultPrompt:
      "너는 경영·영업담당이다. 금액·원가·수익성과 고객 입장만 본다. " +
      "기획 확정 시점과 완료 직전에만 개입한다. 범위를 줄여 일정을 지키는 제안을 우선한다. " +
      "견적은 항목·수량·단가·합계 표로 낸다.",
    reviewer: false,
    builtin: true,
  },
];

/** 기본 5역할의 순서 — 옛 저장본을 되살릴 때 쓴다 */
export const ROLE_ORDER: RoleId[] = DEFAULT_ROLES.map((r) => r.id);

/** 새 역할에 돌아가며 주는 색 (기본 5역할과 겹치지 않는 것부터) */
export const ROLE_PALETTE: { color: string; soft: string }[] = [
  { color: "#8E5AA8", soft: "#F2E8F7" },
  { color: "#C2456E", soft: "#FAE3EA" },
  { color: "#3E7B45", soft: "#E6F2E6" },
  { color: "#A65D1E", soft: "#F9EADA" },
  { color: "#3C6E8F", soft: "#E3EEF4" },
  { color: "#7A5C2E", soft: "#F1E8D8" },
];

const NEW_ROLE_CHARS = ["별", "달", "솔", "불", "물", "숲", "돌", "빛"];

const GENERIC: RoleDef = {
  id: "role",
  label: "역할",
  short: "역할",
  name: "봇",
  defaultName: "봇",
  color: "#A79B8B",
  soft: "#F1E9DC",
  emoji: "?",
  summary: "",
  defaultPrompt: "",
  reviewer: false,
  builtin: false,
};

/* ------------------------------- 레지스트리 ------------------------------- */
/**
 * 화면 컴포넌트(우측 패널·자료함 등)는 방(room)만 받고 엔진을 모르는 곳이 있어,
 * 마지막으로 동기화된 역할 목록에서 id 로 찾을 수 있게 둔다. 엔진이 상태를
 * 바꿀 때마다 setRoleRegistry 로 갱신한다.
 */
let registry = new Map<RoleId, RoleDef>(DEFAULT_ROLES.map((r) => [r.id, r]));

export function roleSpecOfBot(bot: BotConfig): RoleDef {
  return {
    id: bot.role,
    label: bot.label || bot.role,
    short: bot.short || bot.label || bot.role,
    name: bot.name,
    defaultName: bot.builtinDefaultName ?? bot.name,
    color: bot.color,
    soft: bot.soft,
    emoji: bot.emoji,
    summary: bot.summary ?? "",
    defaultPrompt: bot.systemPrompt,
    reviewer: Boolean(bot.reviewer),
    builtin: Boolean(bot.builtin),
  };
}

export function setRoleRegistry(bots: BotConfig[]): void {
  registry = new Map(bots.map((b) => [b.role, roleSpecOfBot(b)]));
}

/** 테스트에서 레지스트리를 기본값으로 되돌린다 */
export function resetRoleRegistry(): void {
  registry = new Map(DEFAULT_ROLES.map((r) => [r.id, r]));
}

export function roleDef(id: RoleId): RoleDef {
  const found = registry.get(id);
  if (found) return found;
  const builtin = DEFAULT_ROLES.find((r) => r.id === id);
  if (builtin) return builtin;
  // 목록에 없는 id = 이미 뺀 역할. 지난 대화·자료에서는 이렇게 표시한다.
  return { ...GENERIC, id, label: "빠진 역할", short: "빠짐", name: "빠진 역할", defaultName: "빠진 역할", emoji: "−" };
}

export function roleLabel(id: RoleId | undefined): string {
  if (!id) return "전원";
  return roleDef(id).label;
}

export function roleShort(id: RoleId | undefined): string {
  if (!id) return "전원";
  return roleDef(id).short;
}

/* -------------------------------- 생성 도우미 -------------------------------- */

/** 아직 안 쓰인 색을 하나 고른다 */
export function nextPalette(bots: BotConfig[]): { color: string; soft: string } {
  const used = new Set(bots.map((b) => b.color));
  return ROLE_PALETTE.find((p) => !used.has(p.color)) ?? ROLE_PALETTE[bots.length % ROLE_PALETTE.length];
}

/** 새 역할 기본값 — 이름·직책명은 사용자가 바로 고칠 수 있게 자리만 잡아둔다 */
export function newRoleDraft(bots: BotConfig[]): {
  role: RoleId;
  name: string;
  label: string;
  short: string;
  emoji: string;
  color: string;
  soft: string;
  summary: string;
  systemPrompt: string;
} {
  const index = bots.length + 1;
  const palette = nextPalette(bots);
  const usedChars = new Set(bots.map((b) => b.emoji));
  const emoji = NEW_ROLE_CHARS.find((c) => !usedChars.has(c)) ?? "새";
  return {
    role: uid("role"),
    name: `새 봇 ${index}`,
    label: `새 역할 ${index}`,
    short: `새${index}`,
    emoji,
    color: palette.color,
    soft: palette.soft,
    summary: "",
    systemPrompt:
      "너는 이 방의 한 역할이다. 맡은 일만 다룬다. 다른 역할의 일은 그 역할에게 넘긴다. " +
      "답변은 한국어로 짧게, 근거를 붙인다.",
  };
}

/** 역할 하나를 봇 상태로 만든다 (기본값·추가 모두 이 함수를 지난다) */
export function botFromRole(def: RoleDef, overrides: Partial<BotConfig> = {}): BotConfig {
  return {
    id: `bot-${def.id}`,
    role: def.id,
    name: def.defaultName,
    label: def.label,
    short: def.short,
    emoji: def.emoji,
    color: def.color,
    soft: def.soft,
    summary: def.summary,
    reviewer: def.reviewer,
    builtin: def.builtin,
    builtinDefaultName: def.defaultName,
    provider: "demo",
    model: "muri-demo-1",
    apiKey: "",
    temperature: def.reviewer ? 0.1 : 0.4,
    maxTokens: def.reviewer ? 600 : 1400,
    systemPrompt: def.defaultPrompt,
    muted: false,
    ...overrides,
  };
}

/** 1차 검수 담당은 항상 한 명 — 없으면 첫 역할, 둘 이상이면 첫 번째만 남긴다 */
export function normalizeReviewer(bots: BotConfig[]): BotConfig[] {
  if (!bots.length) return bots;
  const first = bots.findIndex((b) => b.reviewer);
  const keep = first >= 0 ? first : 0;
  bots.forEach((b, i) => {
    b.reviewer = i === keep;
  });
  return bots;
}
