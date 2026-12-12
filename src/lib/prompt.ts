import type { BotConfig, Room, RoleId } from "./types";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

function protocolHelp(bots: BotConfig[]): string {
  const ids = bots.map((b) => b.role);
  const example = ids[1] ?? ids[0] ?? "plan";
  return `
[출력 규칙 — 반드시 지킨다]
1) 채팅에 남길 말을 한국어로 쓴다. 존댓말, 짧게. 남의 말을 칭찬만 하지 않는다.
2) 다음 발언자를 정한다. 답변 맨 끝에 아래 형식의 한 줄을 붙인다. 이 줄은 채팅에 보이지 않는다.
   <muri>{"next":"${example}","task":{"title":"작업 이름","status":"done"}}</muri>
   - next 값: ${ids.join(" | ")} | null (null = 더 할 말 없음)
   - task: 이번 턴에 갱신한 작업 하나(todo | doing | done | blocked)
3) 문서·코드·견적 같은 산출물은 아래 블록으로 낸다. 블록은 채팅에 카드로 보이고 자료함에 버전으로 쌓인다.
   :::artifact kind="plan|spec|api|schema|design|code|quote|review|status|ref" title="제목" path="폴더/파일.md" lang="md"
   (본문 — 마크다운 또는 코드)
   :::
4) 코드는 파일 경로를 반드시 붙인다. app/ReviewSummary.tsx 처럼.
5) API 키·비밀번호·토큰을 본문에 절대 쓰지 않는다. 환경변수 이름만 쓴다.
`.trim();
}

const REVIEW_HELP = `
[1차 검수 출력 — 검수 담당 역할 전용]
담당 봇의 산출물을 수용 기준과 대조해 판정한다. 판정마다 근거 위치를 붙인다. 근거 없는 PASS는 쓰지 않는다.
:::review verdict="PASS|CONDITIONAL|FAIL" title="1차 검수 · 대상" target="파일 경로"
- [x] 통과 항목 | 근거: design/screen.md §2
- [!] 고칠 항목 | 근거: design/screen.md §4 (빈 상태 없음)
요구: 담당 봇에게 한 줄로 수정 요구
:::
`.trim();

export function recentLines(room: Room, limit = 8, maxChars = 420): string {
  const recent = room.messages.filter((m) => m.kind !== "review" && m.kind !== "system").slice(-limit);
  return recent
    .map((m) => {
      const who = m.author === "user" ? "승혜(사용자)" : m.author === "system" ? "시스템" : `@${m.botId ?? m.role}`;
      const text = m.body.replace(/\s+/g, " ").slice(0, maxChars);
      return `- ${who}: ${text}`;
    })
    .join("\n");
}

export function roleLine(bot: BotConfig): string {
  return `${bot.label}(${bot.name})`;
}

export function buildSystemPrompt(bot: BotConfig, room: Room, bots: BotConfig[], _directive?: string): string {
  const rules = room.rules;
  const reviewer = bots.find((b) => b.reviewer);
  return [
    `너는 '${bot.label}' 역할의 봇 '${bot.name}'다. ${bot.summary ? `맡은 일: ${bot.summary}` : ""}`.trim(),
    bot.systemPrompt || "맡은 역할의 산출물만 낸다.",
    `[방 규칙] 최대 ${rules.maxTurns}턴 · 같은 봇 연속 발언 ${rules.maxConsecutive}회까지 · 예산 $${rules.maxCostUsd}. 연속 발언·동의만 하는 답변은 금지.`,
    `[방 목표] ${room.goal || "(아직 목표 없음)"}`,
    `[이 방의 역할] ${bots.map((b) => `${b.label}(${b.name})`).join(" · ")}`,
    room.steerDirective ? `[사용자 최우선 지시 — 이전 지시를 대체함] ${room.steerDirective}` : "",
    protocolHelp(bots),
    bot.reviewer ? REVIEW_HELP : "",
    reviewer
      ? `검수는 ${reviewer.label}(${reviewer.name})이 한다. 너는 네 역할의 산출물만 낸다. 사람이 중간에 멈추고 방향을 바꿀 수 있음을 기억한다.`
      : "검수 담당 역할이 아직 없다. 너는 네 역할의 산출물만 낸다.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function botNameOf(bots: BotConfig[], role?: RoleId): string {
  if (!role) return "누군가";
  return bots.find((b) => b.role === role)?.name ?? role;
}

export function buildTurnMessages(opts: {
  bot: BotConfig;
  room: Room;
  bots: BotConfig[];
  directive?: string;
  reason?: string;
}): ChatMessage[] {
  const { bot, room, bots, directive, reason } = opts;
  const system = buildSystemPrompt(bot, room, bots, directive);
  const history = room.messages
    .filter((m) => m.kind === "user" || (m.kind === "chat" && m.state === "done"))
    .slice(-8)
    .map<ChatMessage>((m) => ({
      role: m.author === "user" ? "user" : "assistant",
      content:
        m.author === "user"
          ? m.body
          : `${botNameOf(bots, m.role)} (${bots.find((b) => b.role === m.role)?.short ?? m.role ?? ""}): ${m.body.slice(0, 1600)}`,
    }));

  const last = room.messages.filter((m) => m.author === "bot" && m.state === "done").slice(-1)[0];
  const request = [
    `[이번 턴] ${bot.name}(${bot.label}) 차례다.`,
    reason ? `왜 지금 너인가: ${reason}` : "",
    last ? `직전 발언: ${botNameOf(bots, last.role)} — ${last.body.replace(/\s+/g, " ").slice(0, 300)}` : "",
    room.artifacts.length
      ? `지금까지 산출물: ${room.artifacts
          .slice(-6)
          .map((a) => `${a.path} v${a.version}`)
          .join(", ")}`
      : "",
    "역할에 맞는 다음 한 걸음을 하고, 끝에 <muri> 한 줄을 붙여라.",
  ]
    .filter(Boolean)
    .join("\n");

  return [{ role: "system", content: system }, ...history, { role: "user", content: request }];
}

export interface BridgePromptInputLocal {
  botName: string;
  roleLabel: string;
  rolePrompt: string;
  goal: string;
  recent: string;
  request: string;
  source: string;
  directive?: string;
  roles?: string[];
}

/**
 * 피클·뮤즈처럼 API가 없는 앱에 그대로 붙여넣을 질문.
 * 답을 받아오면 사용자가 그대로 다시 붙여넣고, 이 봇의 말풍선으로 기록된다.
 */
export function buildBridgePrompt(input: BridgePromptInputLocal): string {
  const nextIds = input.roles?.length ? input.roles.join("|") : "plan|design|dev|ops|biz";
  return [
    `너는 '${input.roleLabel}' 역할을 맡은 AI다. 지금 한 팀의 협업 방에서 네 차례다.`,
    input.rolePrompt,
    "",
    `[방 목표] ${input.goal || "(목표 없음)"}`,
    input.directive ? `[사용자 최우선 지시] ${input.directive}` : "",
    "",
    "[지금까지의 대화]",
    input.recent || "(없음)",
    "",
    `[이번에 해야 할 일] ${input.request}`,
    "",
    "한국어로 짧게 답해라. 문서·코드가 필요하면 마크다운으로 쓰고 파일 경로를 붙여라.",
    `답변 맨 끝에 다음 발언자를 적어라: <muri>{"next":"${nextIds}|null","task":{"title":"...","status":"done"}}</muri>`,
  ]
    .filter((l) => l !== undefined)
    .join("\n");
}

export function buildReviewMessages(opts: {
  bot: BotConfig;
  room: Room;
  bots: BotConfig[];
  targetBody: string;
  targetPath: string;
}): ChatMessage[] {
  const { bot, room, bots, targetBody, targetPath } = opts;
  const system = [buildSystemPrompt(bot, room, bots), REVIEW_HELP].join("\n\n");
  const user = [
    `[검수 요청] ${targetPath} 를 수용 기준과 대조해 1차 검수해라.`,
    `[방 목표] ${room.goal}`,
    `[수용 기준 산출물] ${room.artifacts
      .filter((a) => a.kind === "spec" || a.kind === "plan")
      .slice(-1)
      .map((a) => `${a.path} v${a.version}\n${a.body.slice(0, 1200)}`)
      .join("\n")}`,
    "[검수 대상 본문]",
    targetBody.slice(0, 3000),
    "판정·항목별 근거·수정 요구를 :::review 블록 하나로만 내라.",
  ].join("\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}
