import type { BotConfig, Room, RoleId, SteerInterpretation } from "./types";

/** 기본 5역할의 말버릇 — 사용자가 바꾼 역할에는 이름·직책명으로 먼저 맞춘다 */
const BUILTIN_WORDS: { re: RegExp; role: RoleId }[] = [
  { re: /화면|디자인|시안|UI|레이아웃|프리/i, role: "design" },
  { re: /개발|코드|구현|API|DB|벡/i, role: "dev" },
  { re: /기획|요구사항|범위|AC|모아/i, role: "plan" },
  { re: /검수|품질|일정|진행|큐/i, role: "ops" },
  { re: /견적|가격|비용|원가|수익|셈/i, role: "biz" },
];

const SCOPE_WORDS: { re: RegExp; label: string }[] = [
  { re: /모바일|393/, label: "모바일 393 기준" },
  { re: /데스크톱|1280|PC/, label: "데스크톱 1280 기준" },
  { re: /너무\s*김|짧게|간결|줄여|줄이/, label: "분량 축소" },
  { re: /빠르|속도|먼저/, label: "순서 앞당김" },
  { re: /빼|제외|건너|범위\s*축소/, label: "범위 축소" },
  { re: /문구|톤|말투/, label: "문구 수정" },
  { re: /색|컬러|디자인/, label: "스타일 수정" },
  { re: /로그인|권한|보안/, label: "권한/보안" },
];

/**
 * 사용자가 한 줄로 던진 개입을 "이렇게 이해했습니다" 카드로 바꾼다.
 * 확정 전에 무엇이 바뀌는지 먼저 보여주는 게 목적이다.
 */
export function interpretSteer(text: string, bots: BotConfig[], room: Room): SteerInterpretation {
  const t = text.trim();
  let target: RoleId | null = null;

  // 1) @봇이름
  for (const bot of bots) {
    if (t.includes(`@${bot.name}`)) {
      target = bot.role;
      break;
    }
  }
  // 2) 사용자가 지은 직책명·짧은 이름
  if (!target) {
    const byLabel = bots.find((b) => (b.label.length >= 2 && t.includes(b.label)) || (b.short.length >= 2 && t.includes(b.short)));
    if (byLabel) target = byLabel.role;
  }
  // 3) 기본 5역할의 말버릇 (그 역할이 아직 방에 있을 때만)
  if (!target) {
    const word = BUILTIN_WORDS.find((w) => w.re.test(t) && bots.some((b) => b.role === w.role));
    if (word) target = word.role;
  }
  if (!target && /전원|모두|다시|전체/.test(t)) target = null;

  const scopeLabels = SCOPE_WORDS.filter((s) => s.re.test(t)).map((s) => s.label);
  if (!scopeLabels.length) scopeLabels.push(t.length > 40 ? "지시문 전체 반영" : "표현·방향 유지");

  const replaced = room.messages.filter(
    (m) => m.kind === "steer" && m.meta.steerStatus !== "superseded",
  ).length;

  const targetBot = target ? bots.find((b) => b.role === target) : undefined;

  return {
    target: targetBot ? `${targetBot.label}(${targetBot.name})` : "전원",
    scope: scopeLabels.join(" · "),
    replaced,
    keepTurn: true,
  };
}

export function formatInterpretation(i: SteerInterpretation, room: Room): string {
  return `→ ${i.target} 우선 · ${i.scope} · 이전 기준 지시 ${i.replaced}건 대체 · 턴 카운터 유지(${Math.min(
    room.turn + 1,
    room.rules.maxTurns,
  )}/${room.rules.maxTurns})`;
}

/** "운영 해석" 카드에서 대상 역할을 다시 찾을 때 (직책명·봇 이름이 바뀌어도) */
export function roleFromTargetText(bots: BotConfig[], target: string): RoleId | null {
  const head = target.split("(")[0]?.trim();
  const found = bots.find((b) => b.label === head || b.name === head);
  return found?.role ?? null;
}

export const QUICK_ACTIONS: { id: string; label: string; text: string }[] = [
  { id: "wrong_direction", label: "방향 틀림", text: "방향이 틀렸어. 지금까지 방향은 접고, 사용자 관점의 최소 흐름부터 다시 잡아줘." },
  { id: "too_long", label: "너무 김", text: "너무 길어. 지금부터 답변은 3줄 이내, 표는 5행 이내로 줄여줘." },
  { id: "skip_this", label: "이건 건너뛰기", text: "이 주제는 건너뛰고 다음 단계로 넘어가." },
  { id: "restart", label: "중단하고 다시", text: "중단하고 다시. 방금 답변은 버리고 같은 요청을 더 짧게 다시 해줘." },
];
