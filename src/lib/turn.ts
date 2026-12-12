import type { BotConfig, RoleId, TurnTask } from "./types";

export interface ParsedTurn {
  say: string;
  next: RoleId | null;
  task?: TurnTask;
  hasProtocol: boolean;
}

function asRole(value: unknown, bots: BotConfig[]): RoleId | null {
  if (typeof value !== "string") return null;
  const v = value.trim().replace(/^@/, "");
  if (!v) return null;
  const byRole = bots.find((b) => b.role === v);
  if (byRole) return byRole.role;
  const byName = bots.find((b) => b.name === v);
  if (byName) return byName.role;
  const byLabel = bots.find((b) => b.label === v || b.short === v);
  if (byLabel) return byLabel.role;
  return null;
}

/** 봇 답변에서 오케스트레이션용 구조(<muri>{...}</muri>, ```json) 를 떼어낸다. */
export function parseTurnResult(text: string, bots: BotConfig[]): ParsedTurn {
  let say = text ?? "";
  let next: RoleId | null = null;
  let task: TurnTask | undefined;
  let hasProtocol = false;

  const tagMatch = say.match(/<muri>\s*([\s\S]*?)\s*<\/muri>/i);
  const fenceMatch = say.match(/```json\s*([\s\S]*?)```/i);
  let payload: Record<string, unknown> | null = null;

  if (tagMatch) {
    try {
      payload = JSON.parse(tagMatch[1]) as Record<string, unknown>;
      say = say.replace(tagMatch[0], "");
    } catch {
      payload = null;
    }
  }

  if (!payload && fenceMatch) {
    try {
      const parsed = JSON.parse(fenceMatch[1]) as Record<string, unknown>;
      if (parsed && (("next" in parsed) || ("task" in parsed) || ("say" in parsed))) {
        payload = parsed;
        say = say.replace(fenceMatch[0], "");
      }
    } catch {
      payload = null;
    }
  }

  if (payload) {
    hasProtocol = true;
    if ("say" in payload && typeof payload.say === "string" && payload.say.trim()) {
      say = payload.say.trim() + "\n\n" + say;
    }
    if ("next" in payload) next = asRole(payload.next, bots);
    const rawTask = payload.task as Record<string, unknown> | undefined;
    if (rawTask && typeof rawTask.title === "string") {
      const status = rawTask.status;
      task = {
        id: typeof rawTask.id === "string" ? rawTask.id : undefined,
        title: rawTask.title,
        status:
          status === "todo" || status === "doing" || status === "done" || status === "blocked" ? status : "done",
      };
    }
  }

  if (!hasProtocol) {
    // 구조가 없으면 본문의 @멘션으로 다음 발언자를 추론한다(멘션 라우팅 모드).
    const mentions = Array.from(say.matchAll(/@([가-힣A-Za-z0-9_]+)/g)).map((m) => m[1]);
    for (const name of mentions) {
      const found = bots.find((b) => b.name === name) ?? bots.find((b) => b.role === name);
      if (found) {
        next = found.role;
        break;
      }
    }
  }

  return { say: say.trim(), next, task, hasProtocol };
}

/** 같은 결론이 반복되는지(무진전) 판단 — 토큰 자카드 유사도 */
export function similarity(a: string, b: string): number {
  const tok = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .filter((w) => w.length > 1),
    );
  const A = tok(a);
  const B = tok(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((w) => {
    if (B.has(w)) inter += 1;
  });
  return inter / (A.size + B.size - inter);
}

export function isNoProgress(bodies: string[], taskSignature: string, prevSignature: string): boolean {
  if (bodies.length < 3) return false;
  const [c, b, a] = bodies.slice(-3);
  const sim = (similarity(a, b) + similarity(b, c) + similarity(a, c)) / 3;
  const stalled = taskSignature === prevSignature;
  return sim >= 0.82 && stalled;
}
