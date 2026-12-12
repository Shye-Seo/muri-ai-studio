import { diffCounts, extractArtifacts, nextVersion, stripArtifactBlocks, visibleStreamText } from "./artifacts";
import { demoBotResponse, demoReviewResponse } from "./demo";
import { uid } from "./ids";
import {
  decideNext,
  needsReview,
  overBudget,
  reviewerRole,
  reviewerRoleOf,
  reviewTarget,
  taskSignature,
} from "./orchestrator";
import {
  buildBridgePrompt,
  buildReviewMessages,
  buildTurnMessages,
  recentLines,
  type ChatMessage,
} from "./prompt";
import { estimateCost, estimateTokens, providerPreset } from "./providers";
import { mechanicalChecks, parseReview, reviewStateFromVerdict, validateReview } from "./review";
import { DEFAULT_ROLES, MAX_ROLES, MIN_ROLES, botFromRole, roleDef, setRoleRegistry } from "./roles";
import { QUICK_ACTIONS, interpretSteer, roleFromTargetText } from "./steer";
import { createRoleBot, createRoom, sanitizeRoomRoles, saveState } from "./storage";
import { isNoProgress, parseTurnResult } from "./turn";
import type {
  AppState,
  Artifact,
  BotConfig,
  FileEvent,
  Message,
  QuickActionId,
  ReviewResult,
  RoleId,
  Room,
  StopReason,
  TaskItem,
} from "./types";

export interface ChatResult {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
  error?: { code: string; message: string };
}

export type Transport = (args: { bot: BotConfig; messages: ChatMessage[]; signal: AbortSignal }) => Promise<ChatResult>;

export interface EngineDeps {
  transport: Transport;
  /** 테스트·E2E 에서 타자 시뮬레이션을 끈다 */
  instant?: boolean;
  /** 한 메시지를 타자로 흘리는 목표 시간(ms) */
  typeMs?: number;
  persist?: (state: AppState) => void;
  now?: () => string;
}

const STOP_NOTE =
  "중단했습니다. 지금 하던 작업을 끊었습니다. 아래 입력창에 한 줄로 말하면 그 문장으로 다시 시작합니다. (턴 카운터 유지)";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const defaultTransport: Transport = async ({ bot, messages, signal }) => {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      provider: bot.provider,
      model: bot.model,
      baseUrl: bot.baseUrlOverride,
      apiKey: bot.apiKey,
      temperature: bot.temperature,
      maxTokens: bot.maxTokens,
      messages,
    }),
    signal,
  });
  const data = (await res.json()) as ChatResult & { error?: { code: string; message: string } };
  if (!res.ok || data.error) {
    return {
      text: "",
      error: data.error ?? { code: res.status === 401 ? "auth" : res.status === 429 ? "limit" : "provider", message: "요청 실패" },
    };
  }
  return data;
};

export class MuriEngine {
  state: AppState;
  private deps: EngineDeps;
  private listeners = new Set<() => void>();
  private abort: AbortController | null = null;
  private running = false;
  private stopRequested = false;
  private resumeRequested = false;
  private lastTaskSig = "";

  constructor(initial: AppState, deps: Partial<EngineDeps> = {}) {
    this.state = initial;
    setRoleRegistry(initial.bots);
    this.deps = {
      transport: deps.transport ?? defaultTransport,
      instant: deps.instant ?? false,
      typeMs: deps.typeMs ?? 1300,
      persist: deps.persist ?? ((s) => saveState(s)),
      now: deps.now ?? (() => new Date().toISOString()),
    };
  }

  /* ---------------------------------- 구독 ---------------------------------- */

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit(commit = true): void {
    // 화면 컴포넌트가 역할 정보를 id 로 찾을 수 있게 매번 동기화한다
    setRoleRegistry(this.state.bots);
    this.state.savedAt = this.deps.now!();
    if (commit) this.deps.persist?.(this.state);
    this.listeners.forEach((l) => l());
  }

  get room(): Room {
    return this.state.rooms.find((r) => r.id === this.state.activeRoomId) ?? this.state.rooms[0];
  }

  private bot(role: RoleId): BotConfig | undefined {
    return this.state.bots.find((b) => b.role === role && !b.muted);
  }

  /** 방을 옮겨 다니는 중에도 원래 방에 써야 하는 작업이 있다(진행 중 턴) */
  private roomById(id?: string): Room {
    return (id && this.state.rooms.find((r) => r.id === id)) || this.room;
  }

  /* ------------------------------- 메시지 헬퍼 ------------------------------- */

  private push(
    partial: Omit<Message, "id" | "roomId" | "createdAt" | "meta"> & { meta?: Message["meta"] },
    room: Room = this.room,
  ): Message {
    const msg: Message = {
      id: uid("msg"),
      roomId: room.id,
      createdAt: this.deps.now!(),
      meta: partial.meta ?? {},
      ...partial,
    };
    room.messages.push(msg);
    return msg;
  }

  private note(text: string, room: Room = this.room): void {
    const last = room.messages[room.messages.length - 1];
    if (last && last.kind === "system" && last.body === text) return; // 같은 안내 중복 방지
    this.push({ kind: "system", author: "system", body: text, turn: room.turn, state: "done" }, room);
  }

  /* --------------------------------- 사용자 --------------------------------- */

  async sendUser(text: string): Promise<void> {
    const clean = text.trim();
    if (!clean) return;
    const room = this.room;
    if (room.state === "awaiting_manual") {
      this.note("수동 입력 대기 중입니다. 카드에 답을 붙여넣거나 [이 역할은 건너뛰기]를 눌러주세요.");
      this.emit();
      return;
    }
    if (room.turn >= room.rules.maxTurns) {
      this.note(`최대 턴(${room.rules.maxTurns})에 도달했습니다. 방 규칙에서 최대 턴을 늘리면 계속할 수 있습니다.`);
      this.emit();
      return;
    }

    this.push({ kind: "user", author: "user", body: clean, turn: room.turn, state: "done" });
    if (!room.goal) room.goal = clean;

    const mentioned: RoleId[] = [];
    for (const m of clean.matchAll(/@([가-힣A-Za-z0-9_]+)/g)) {
      const found = this.state.bots.find((b) => b.name === m[1] || b.label === m[1] || b.short === m[1]);
      if (found && !mentioned.includes(found.role)) mentioned.push(found.role);
    }
    if (mentioned.length) room.pendingMentions = mentioned;

    if (room.state === "done" || room.state === "stopped") {
      room.state = "running";
      room.stopReason = undefined;
    }
    room.state = "running";
    this.stopRequested = false;
    this.emit();
    void this.loop();
  }

  /* --------------------------------- 루프 ---------------------------------- */

  private async loop(): Promise<void> {
    if (this.running) {
      this.resumeRequested = true;
      return;
    }
    this.running = true;
    this.resumeRequested = false;
    try {
      let guard = 0;
      while (guard < 40) {
        guard += 1;
        const room = this.room;
        if (this.stopRequested || room.state !== "running") break;

        if (room.turn >= room.rules.maxTurns) {
          this.finish("max_turns", `최대 턴(${room.rules.maxTurns})에 도달해 자동 정지했습니다. 사람 판단이 필요합니다.`);
          break;
        }
        if (overBudget(room)) {
          this.finish("max_cost", `방 예산($${room.rules.maxCostUsd})을 다 써서 정지했습니다.`);
          break;
        }

        const decision = decideNext({ room, bots: this.state.bots, declaredNext: room.nextHint });
        if (decision.kind === "end") {
          this.finish("complete", "더 발언할 봇이 없어 라운드를 닫았습니다.");
          break;
        }
        const bot = this.bot(decision.role);
        if (!bot) break;

        if (bot.provider === "manual_bridge") {
          this.openManualBridge(bot, decision.reason);
          break;
        }

        const ok = await this.runBotTurn(bot, decision.reason);
        if (!ok) break;
        if (this.stopRequested || this.room.state !== "running") break;
      }
    } finally {
      this.running = false;
      this.emit();
      if (this.resumeRequested && this.room.state === "running" && !this.stopRequested) {
        this.resumeRequested = false;
        void this.loop();
      }
    }
  }

  private finish(reason: StopReason, note?: string): void {
    const room = this.room;
    room.state = "done";
    room.stopReason = reason;
    if (note) this.note(note);
    this.emit();
  }

  /* ------------------------------- 봇 한 턴 -------------------------------- */

  private async runBotTurn(bot: BotConfig, reason: string): Promise<boolean> {
    const room = this.room;
    room.turn += 1;
    const message = this.push({
      kind: "chat",
      author: "bot",
      botId: bot.id,
      role: bot.role,
      body: "",
      turn: room.turn,
      state: "streaming",
      meta: { provider: bot.provider, model: bot.model },
    }, room);
    this.emit();

    const controller = new AbortController();
    this.abort = controller;
    const directive = room.steerDirective;

    let raw = "";
    let error: { code: string; message: string } | undefined;

    if (bot.provider === "demo") {
      // 같은 역할의 "경로별 최신 버전" 중 검수 지적이 남은 게 있으면 수정 턴이다
      const latestByPath = new Map<string, Artifact>();
      room.artifacts.forEach((a) => {
        if (a.role === bot.role) latestByPath.set(a.path, a);
      });
      const phase: "first" | "revision" = [...latestByPath.values()].some(
        (a) => a.reviewState === "conditional" || a.reviewState === "fail",
      )
        ? "revision"
        : "first";
      raw = demoBotResponse({
        role: bot.role,
        name: bot.name,
        label: bot.label,
        goal: room.goal,
        turn: room.turn,
        phase,
        directive,
        short: /3줄|짧게|줄여/.test(directive ?? ""),
      });
      const typed = await this.typeMessage(message, raw);
      if (!typed) return false;
    } else {
      try {
        const messages = buildTurnMessages({ bot, room, bots: this.state.bots, directive, reason });
        const result = await this.deps.transport({ bot, messages, signal: controller.signal });
        if (result.error) error = result.error;
        else raw = result.text;
      } catch (err) {
        if (controller.signal.aborted) {
          this.markCancelled(message);
          return false;
        }
        error = { code: "network", message: err instanceof Error ? err.message : "네트워크 오류" };
      }
      if (error) {
        this.failMessage(message, error, bot);
        return false;
      }
      if (this.stopRequested || controller.signal.aborted) {
        this.abort = null;
        this.markCancelled(message);
        return false;
      }
      const typed = await this.typeMessage(message, raw);
      if (!typed) return false;
    }

    this.abort = null;
    this.applyBotOutput(bot, message, raw);
    this.emit();

    if (message.meta.error) return false;

    const created = room.artifacts.filter((a) => message.meta.artifactIds?.includes(a.id));
    if (needsReview(bot.role, created, this.state.bots)) {
      const target = reviewTarget(created);
      if (target) await this.runReview(bot.role, target, room);
    }

    this.lastTaskSig = taskSignature(room);
    return true;
  }

  private async typeMessage(message: Message, full: string): Promise<boolean> {
    if (this.stopRequested) {
      this.markCancelled(message);
      return false;
    }
    if (this.deps.instant) {
      message.body = full;
      message.state = "done";
      this.emit(false);
      return true;
    }
    const total = Math.max(1, full.length);
    const chunk = Math.max(3, Math.ceil(total / Math.max(8, Math.round((this.deps.typeMs ?? 1300) / 40))));
    const delay = 16;
    for (let i = 0; i < full.length; i += chunk) {
      if (this.stopRequested) {
        this.markCancelled(message);
        return false;
      }
      message.body = visibleStreamText(full.slice(0, Math.min(full.length, i + chunk)));
      this.emit(false);
      await sleep(delay);
    }
    message.body = full;
    message.state = "done";
    this.emit(false);
    return true;
  }

  private cancelledBody(body: string): string {
    const hadArtifact = /▤ 산출물/.test(body);
    const cleaned = body.replace(/\n?▤ 산출물[^\n]*/g, "").trim();
    const suffix = hadArtifact ? "(중단됨 · 만들던 산출물은 저장하지 않았습니다)" : "(중단됨)";
    return cleaned ? `${cleaned}\n\n${suffix}` : suffix;
  }

  private markCancelled(message: Message): void {
    message.state = "cancelled";
    if (!message.body.includes("(중단됨")) {
      message.body = this.cancelledBody(message.body);
    }
    const room = this.roomById(message.roomId);
    room.state = "paused";
    room.stopReason = "paused";
    room.stoppedCount += 1;
    this.note(STOP_NOTE, room);
    this.emit();
  }

  private failMessage(message: Message, error: { code: string; message: string }, bot: BotConfig): void {
    message.state = "error";
    message.meta.error = error;
    message.body = "";
    const label =
      error.code === "auth"
        ? "키 오류(401) — 봇 설정에서 API 키를 확인하세요."
        : error.code === "limit"
          ? "한도·과금(429) — 제공자 한도에 걸렸습니다. 무료 티어는 분당 호출이 낮습니다."
          : error.code === "network"
            ? "연결 실패 — 주소(로컬이면 Ollama 실행 여부)를 확인하세요."
            : "제공자 장애(5xx) — 잠시 뒤 다시 시도하세요.";
    const room = this.roomById(message.roomId);
    this.note(`${bot.name} 호출 실패 · ${label} ${error.message ? `(${error.message})` : ""}`, room);
    room.state = "paused";
    room.stopReason = "failed";
    this.emit();
  }

  /** 산출물 추출 · 작업 보드 · 턴 카운터 · 다음 발언자 반영 */
  private applyBotOutput(bot: BotConfig, message: Message, raw: string): void {
    const room = this.roomById(message.roomId);
    const parsed = parseTurnResult(raw, this.state.bots);
    const extracted = extractArtifacts(raw);
    const created: Artifact[] = [];

    for (const item of extracted) {
      const previous = [...room.artifacts].filter((a) => a.path === item.path).slice(-1)[0];
      const version = nextVersion(room.artifacts, item.path);
      const diff = diffCounts(previous?.body ?? "", item.body);
      const artifact: Artifact = {
        id: uid("art"),
        roomId: room.id,
        kind: item.kind,
        title: item.title,
        path: item.path,
        version,
        body: item.body,
        language: item.language,
        botId: bot.id,
        role: bot.role,
        turn: room.turn,
        reviewState: "none",
        supersedes: previous?.id,
        createdAt: this.deps.now!(),
      };
      room.artifacts.push(artifact);
      created.push(artifact);

      const event: FileEvent = {
        id: uid("fe"),
        roomId: room.id,
        path: item.path,
        op: version > 1 ? "update" : "create",
        additions: diff.additions,
        deletions: diff.deletions,
        botId: bot.id,
        role: bot.role,
        turn: room.turn,
        createdAt: this.deps.now!(),
      };
      room.fileEvents.push(event);
    }

    message.body = stripArtifactBlocks(parsed.say) || (created.length ? "" : parsed.say);
    message.state = "done";
    message.meta.artifactIds = created.map((a) => a.id);
    message.meta.next = parsed.next;
    message.meta.tokens = estimateTokens(raw);
    message.meta.task = parsed.task;

    const inTok = estimateTokens(`${room.goal}\n${raw}`);
    const outTok = estimateTokens(raw);
    message.meta.cost = bot.provider === "demo" ? 0 : estimateCost(bot.model, inTok, outTok);
    room.costUsd = Number((room.costUsd + (message.meta.cost ?? 0)).toFixed(6));

    if (parsed.task) {
      const existing = room.tasks.find((t) => t.title === parsed.task!.title);
      if (existing) {
        existing.status = parsed.task.status;
        existing.role = bot.role;
        existing.updatedAt = this.deps.now!();
      } else {
        room.tasks.push({
          id: uid("task"),
          title: parsed.task.title,
          status: parsed.task.status,
          role: bot.role,
          updatedAt: this.deps.now!(),
        } satisfies TaskItem);
      }
    }

    room.consecutive = { [bot.role]: (room.consecutive[bot.role] ?? 0) + 1 };
    room.lastSpeaker = bot.role;
    room.nextHint = parsed.next;
    room.pendingMentions = room.pendingMentions.filter((r) => r !== bot.role);

    if (!parsed.next && parsed.task?.status === "done" && bot.role === reviewerRoleOf(this.state.bots) && this.reviewerClosesRound(bot.role)) {
      room.state = "done";
      room.stopReason = "complete";
      this.note(`${bot.label}(${bot.name})이 라운드를 닫았습니다. 산출물은 자료함에, 변경 이력은 실시간 개발에 남아 있습니다.`, room);
    }

    const bodies = room.messages
      .filter((m) => m.author === "bot" && m.state === "done" && m.kind === "chat")
      .map((m) => m.body);
    const sig = taskSignature(room);
    if (isNoProgress(bodies, sig, this.lastTaskSig) && room.state === "running") {
      room.state = "paused";
      room.stopReason = "no_progress";
      this.note("최근 3개 답변이 거의 같은 결론입니다. 합의가 아니라 동조일 수 있어 자동 진행을 멈췄습니다.", room);
    }
  }

  /** 검수 담당이 라운드를 닫아도 되는가 — 뒤에 아직 말할 역할이 남아 있으면 닫지 않는다 */
  private reviewerClosesRound(role: RoleId): boolean {
    const usable = this.state.bots.filter((b) => !b.muted);
    const index = usable.findIndex((b) => b.role === role);
    if (index < 0) return false;
    const gate = this.state.bots.find((b) => b.role === "biz")?.role;
    return usable.slice(index + 1).every((b) => b.role === gate);
  }

  /* -------------------------------- 1차 검수 -------------------------------- */

  private async runReview(authorRole: RoleId, target: Artifact, room: Room = this.room): Promise<void> {
    const rRole = reviewerRole(authorRole, this.state.bots);
    if (!rRole) {
      this.note("검수 담당 역할이 없어 1차 검수를 건너뜁니다. 역할 관리에서 1차 검수 담당을 지정하세요.", room);
      return;
    }
    const reviewer = this.bot(rRole);
    if (!reviewer) {
      this.note("검수 담당 봇이 음소거 상태라 1차 검수를 건너뜁니다.", room);
      return;
    }
    if (reviewer.provider === "manual_bridge") {
      this.note(`${reviewer.name}가 수동 브릿지라 1차 검수를 자동으로 돌릴 수 없습니다. 자료함에서 직접 확인하세요.`, room);
      return;
    }

    const message = this.push({
      kind: "review",
      author: "bot",
      botId: reviewer.id,
      role: rRole,
      body: "",
      turn: room.turn,
      state: "streaming",
      meta: { provider: reviewer.provider, model: reviewer.model },
    }, room);
    this.emit();

    let text = "";
    let review: ReviewResult | null = null;

    if (reviewer.provider === "demo") {
      const res = demoReviewResponse({ target, revision: target.version > 1, goal: room.goal });
      text = res.text;
      review = res.review;
      message.body = stripArtifactBlocks(text).replace(/:::review[\s\S]*?:::/g, "").trim();
      message.state = "done";
      this.emit();
    } else {
      try {
        const messages = buildReviewMessages({
          bot: reviewer,
          room,
          bots: this.state.bots,
          targetBody: target.body,
          targetPath: target.path,
        });
        const result = await this.deps.transport({ bot: reviewer, messages, signal: new AbortController().signal });
        if (result.error) {
          this.failMessage(message, result.error, reviewer);
          return;
        }
        text = result.text;
        message.body = stripArtifactBlocks(text).replace(/:::review[\s\S]*?:::/g, "").trim() || "검수 결과를 남겼습니다.";
        message.state = "done";
      } catch (err) {
        this.failMessage(message, { code: "network", message: err instanceof Error ? err.message : "검수 실패" }, reviewer);
        return;
      }
      review = parseReview(text);
    }

    const checks = mechanicalChecks(target.body, target.kind);
    if (!review) {
      this.note(`${reviewer.name}의 검수 응답에서 판정을 읽지 못했습니다. 사람이 직접 확인해야 합니다.`, room);
      room.state = "paused";
      room.stopReason = "failed";
      this.emit();
      return;
    }
    const validated = validateReview(review, checks);

    message.meta.review = validated;
    message.meta.tokens = estimateTokens(text);

    target.reviewState = reviewStateFromVerdict(validated.verdict);
    room.reviewedPaths.push(target.path);
    room.reviewAttempts[target.path] = (room.reviewAttempts[target.path] ?? 0) + 1;

    const reviewPath = `review/${target.path.replace(/\.[a-z0-9]+$/i, "")}-review.md`;
    const reviewArtifact: Artifact = {
      id: uid("art"),
      roomId: room.id,
      kind: "review",
      title: validated.title,
      path: reviewPath,
      version: nextVersion(room.artifacts, reviewPath),
      body: text,
      botId: reviewer.id,
      role: rRole,
      turn: room.turn,
      reviewState: "none",
      reviewOf: target.id,
      createdAt: this.deps.now!(),
    };
    room.artifacts.push(reviewArtifact);
    message.meta.artifactIds = [reviewArtifact.id];

    if (validated.verdict === "CONDITIONAL") {
      const attempts = room.reviewAttempts[target.path];
      if (attempts <= 2) {
        room.pendingMentions = [authorRole];
        this.note(`검수 조건부 통과(${attempts}회차) — ${roleDef(authorRole).label}에게 수정 1건을 자동 전달했습니다.`, room);
      } else {
        room.state = "paused";
        room.stopReason = "failed";
        this.note("같은 지적이 2회 반복됐습니다. 요구사항이 애매한 것으로 보고 사람을 호출합니다.", room);
      }
    } else if (validated.verdict === "FAIL") {
      room.state = "paused";
      room.stopReason = "failed";
      this.note("검수 반려(FAIL) — 자동 진행을 멈추고 사람을 호출합니다.", room);
    }

    this.emit();
  }

  /* ------------------------------ 수동 브릿지 ------------------------------- */

  private openManualBridge(bot: BotConfig, reason: string): void {
    const room = this.room;
    const source = bot.model || bot.manualSource || "피클";
    const prompt = buildBridgePrompt({
      botName: bot.name,
      roleLabel: bot.label,
      rolePrompt: bot.systemPrompt,
      roles: this.state.bots.map((b) => b.role),
      goal: room.goal,
      recent: recentLines(room, 6, 320),
      request: `${reason}에 따라 ${bot.label} 산출물을 낼 차례다.`,
      source,
      directive: room.steerDirective,
    });

    this.push({
      kind: "manual_request",
      author: "system",
      role: bot.role,
      botId: bot.id,
      body: `${bot.name} · 수동 입력 대기`,
      turn: room.turn,
      state: "awaiting_manual",
      meta: { manualPrompt: prompt, manualSource: source, provider: "manual_bridge", model: source },
    });
    room.state = "awaiting_manual";
    this.emit();
  }

  async submitManual(messageId: string, text: string): Promise<void> {
    const room = this.room;
    const req = room.messages.find((m) => m.id === messageId);
    if (!req || req.state !== "awaiting_manual") return;
    const bot = this.state.bots.find((b) => b.id === req.botId);
    if (!bot) return;
    const clean = text.trim();
    if (!clean) return;

    req.state = "done";
    room.turn += 1;
    const message = this.push({
      kind: "chat",
      author: "bot",
      botId: bot.id,
      role: bot.role,
      body: clean,
      turn: room.turn,
      state: "done",
      meta: {
        provider: "manual_bridge",
        model: bot.model,
        manual: true,
        manualSource: req.meta.manualSource,
        tokens: estimateTokens(clean),
        cost: 0,
      },
    });
    const parsed = parseTurnResult(clean, this.state.bots);
    message.meta.next = parsed.next;

    room.state = "running";
    room.stopReason = undefined;
    this.stopRequested = false;

    // 수동 답변도 산출물·파일 변경으로 반영한다
    const created: Artifact[] = [];
    for (const item of extractArtifacts(clean)) {
      const previous = [...room.artifacts].filter((a) => a.path === item.path).slice(-1)[0];
      const diff = diffCounts(previous?.body ?? "", item.body);
      const artifact: Artifact = {
        id: uid("art"),
        roomId: room.id,
        kind: item.kind,
        title: item.title,
        path: item.path,
        version: nextVersion(room.artifacts, item.path),
        body: item.body,
        language: item.language,
        botId: bot.id,
        role: bot.role,
        turn: room.turn,
        reviewState: "none",
        supersedes: previous?.id,
        createdAt: this.deps.now!(),
      };
      room.artifacts.push(artifact);
      created.push(artifact);
      room.fileEvents.push({
        id: uid("fe"),
        roomId: room.id,
        path: item.path,
        op: artifact.version > 1 ? "update" : "create",
        additions: diff.additions,
        deletions: diff.deletions,
        botId: bot.id,
        role: bot.role,
        turn: room.turn,
        createdAt: this.deps.now!(),
      });
    }
    message.body = stripArtifactBlocks(parsed.say) || clean;
    message.meta.artifactIds = created.map((a) => a.id);

    room.consecutive = { [bot.role]: 1 };
    room.lastSpeaker = bot.role;
    room.nextHint = parsed.next;
    room.pendingMentions = [];

    this.note(`${req.meta.manualSource ?? "수동"} 답변을 ${bot.name}의 발언으로 기록하고 다음 턴으로 넘겼습니다.`);
    this.emit();
    void this.loop();
  }

  async skipManual(messageId: string): Promise<void> {
    const room = this.room;
    const req = room.messages.find((m) => m.id === messageId);
    if (!req) return;
    req.state = "done";
    const bot = this.state.bots.find((b) => b.id === req.botId);
    if (bot) {
      room.lastSpeaker = bot.role;
      room.consecutive = { [bot.role]: 1 };
    }
    room.nextHint = null;
    room.pendingMentions = [];
    room.state = "running";
    this.note(`${bot?.name ?? "해당 봇"} 차례를 건너뛰고 다음 봇으로 넘어갑니다.`);
    this.emit();
    void this.loop();
  }

  /* -------------------------------- 중단·개입 -------------------------------- */

  async stop(): Promise<void> {
    const room = this.room;
    this.stopRequested = true;
    this.abort?.abort();
    this.abort = null;
    const streaming = [...room.messages].reverse().find((m) => m.state === "streaming");
    if (streaming) {
      streaming.state = "cancelled";
      if (!streaming.body.includes("(중단됨")) {
        streaming.body = this.cancelledBody(streaming.body);
      }
    }
    if (room.state === "running") {
      room.state = "paused";
      room.stopReason = "paused";
      room.stoppedCount += 1;
      this.note(STOP_NOTE);
    }
    this.emit();
  }

  async steer(text: string, opts: { autoConfirm?: boolean } = {}): Promise<void> {
    const room = this.room;
    const clean = text.trim();
    if (!clean) return;
    if (room.state === "running") await this.stop();

    const interpretation = interpretSteer(clean, this.state.bots, room);
    const targetRole = roleFromTargetText(this.state.bots, interpretation.target);
    const message = this.push({
      kind: "steer",
      author: "user",
      body: clean,
      turn: room.turn,
      state: "done",
      meta: {
        interpretation,
        steerStatus: opts.autoConfirm ? "confirmed" : "pending",
        targetRole: targetRole ?? undefined,
      },
    });
    room.state = "paused";

    if (opts.autoConfirm) {
      this.applyConfirmedSteer(message);
    }
    this.emit();
  }

  private applyConfirmedSteer(message: Message): void {
    const room = this.room;
    room.messages.forEach((m) => {
      if (m.kind === "steer" && m.id !== message.id && m.meta.steerStatus === "confirmed") {
        m.meta.steerStatus = "superseded";
      }
    });
    message.meta.steerStatus = "confirmed";
    room.steerDirective = message.body;
    const target = message.meta.targetRole;
    room.pendingMentions = target ? [target] : [];
    room.state = "running";
    room.stopReason = undefined;
    this.stopRequested = false;
  }

  async confirmSteer(messageId: string): Promise<void> {
    const room = this.room;
    const message = room.messages.find((m) => m.id === messageId);
    if (!message || message.kind !== "steer") return;
    this.applyConfirmedSteer(message);
    this.emit();
    void this.loop();
  }

  /** "문장 고치기" — 카드에서 문장을 지우고 입력창으로 되돌린다 */
  editSteer(messageId: string): void {
    const room = this.room;
    const idx = room.messages.findIndex((m) => m.id === messageId && m.kind === "steer");
    if (idx < 0) return;
    const body = room.messages[idx].body;
    room.messages.splice(idx, 1);
    room.state = "paused";
    this.emit();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("muri:edit-steer", { detail: body }));
    }
  }

  /** 사람이 1차 검수 판정을 뒤집는다 */
  humanReviewDecision(messageId: string, decision: "pass" | "request"): void {
    const room = this.room;
    const msg = room.messages.find((m) => m.id === messageId);
    if (!msg || !msg.meta.review) return;
    const review = msg.meta.review;
    review.verdict = decision === "pass" ? "PASS" : "CONDITIONAL";
    review.downgraded = false;
    msg.meta.steerStatus = "confirmed";

    const reviewArtifact = room.artifacts.find((a) => msg.meta.artifactIds?.includes(a.id));
    const target = reviewArtifact?.reviewOf ? room.artifacts.find((a) => a.id === reviewArtifact.reviewOf) : undefined;
    if (target) target.reviewState = decision === "pass" ? "pass" : "conditional";

    if (decision === "request" && target?.role) {
      room.pendingMentions = [target.role];
      this.note(`사람이 수정을 요구했습니다 — ${roleDef(target.role).label}에게 다시 전달합니다.`);
      room.state = "running";
      this.stopRequested = false;
      this.emit();
      void this.loop();
      return;
    }
    this.note("사람이 1차 검수를 통과로 확정했습니다.");
    this.emit();
  }

  async quickAction(id: QuickActionId): Promise<void> {
    const action = QUICK_ACTIONS.find((a) => a.id === id);
    if (!action) return;
    if (id === "skip_this") {
      const room = this.room;
      if (room.state === "running") await this.stop();
      room.pendingMentions = [];
      room.nextHint = null;
      await this.steer(action.text, { autoConfirm: true });
      return;
    }
    await this.steer(action.text, { autoConfirm: true });
  }

  async resume(): Promise<void> {
    const room = this.room;
    if (room.state === "awaiting_manual") return;
    room.state = "running";
    room.stopReason = undefined;
    this.stopRequested = false;
    this.emit();
    void this.loop();
  }

  /* --------------------------------- 설정 ---------------------------------- */

  updateBot(id: string, patch: Partial<BotConfig>): void {
    const bot = this.state.bots.find((b) => b.id === id);
    if (!bot) return;
    Object.assign(bot, patch);
    if (patch.provider) {
      const preset = providerPreset(patch.provider);
      if (patch.model === undefined) bot.model = preset.models[0] ?? "";
      if (patch.provider === "manual_bridge" && !patch.model) bot.model = preset.models[0] ?? "피클";
    }
    this.emit();
  }

  updateRoom(patch: Partial<Room>): void {
    Object.assign(this.room, patch);
    this.emit();
  }

  setActiveRoom(id: string): void {
    if (!this.state.rooms.some((r) => r.id === id)) return;
    this.stopRequested = true;
    const previous = this.room;
    if (previous && previous.id !== id && previous.state === "running") {
      // 진행 중이던 방은 멈춘 상태로 남긴다(다른 방에서 계속 도는 것처럼 보이지 않게)
      previous.state = "paused";
      previous.stopReason = "paused";
    }
    this.state.activeRoomId = id;
    this.emit();
  }

  createRoom(title: string, goal: string): Room {
    const room = createRoom(title || "새 방", goal);
    room.state = "idle";
    const previous = this.room;
    if (previous && previous.state === "running") {
      previous.state = "paused";
      previous.stopReason = "paused";
    }
    this.stopRequested = true;
    this.state.rooms.unshift(room);
    this.state.activeRoomId = room.id;
    this.emit();
    return room;
  }

  replaceState(next: AppState): void {
    this.state = next;
    this.state.rooms.forEach((room) => sanitizeRoomRoles(room, this.state.bots));
    this.emit();
  }

  /* --------------------------------- 역할 관리 --------------------------------- */

  /** 역할 추가 — 8개를 넘기면 null. 검수 담당 앞에 넣어 마무리 역할이 마지막에 남게 한다. */
  addRole(overrides: Partial<BotConfig> = {}): BotConfig | null {
    if (this.state.bots.length >= MAX_ROLES) return null;
    const bot = createRoleBot(this.state.bots, overrides);
    const reviewerIndex = this.state.bots.findIndex((b) => b.reviewer);
    if (reviewerIndex >= 0) this.state.bots.splice(reviewerIndex, 0, bot);
    else this.state.bots.push(bot);
    this.emit();
    return bot;
  }

  /** 역할 정보(직책명·이름·설명·아이콘·색) 수정 */
  updateRole(role: RoleId, patch: Partial<BotConfig>): void {
    const bot = this.state.bots.find((b) => b.role === role);
    if (!bot) return;
    if (typeof patch.label === "string") bot.label = patch.label;
    if (typeof patch.short === "string") bot.short = patch.short;
    if (typeof patch.name === "string") bot.name = patch.name;
    if (typeof patch.emoji === "string") bot.emoji = patch.emoji.slice(0, 2) || bot.emoji;
    if (typeof patch.color === "string" && /^#[0-9a-fA-F]{6}$/.test(patch.color)) bot.color = patch.color;
    if (typeof patch.soft === "string" && /^#[0-9a-fA-F]{6}$/.test(patch.soft)) bot.soft = patch.soft;
    if (typeof patch.summary === "string") bot.summary = patch.summary;
    this.emit();
  }

  /** 역할 삭제 — 2개 밑으로는 못 내린다 */
  removeRole(role: RoleId): boolean {
    if (this.state.bots.length <= MIN_ROLES) return false;
    const index = this.state.bots.findIndex((b) => b.role === role);
    if (index < 0) return false;
    const [removed] = this.state.bots.splice(index, 1);
    if (removed.reviewer && this.state.bots.length) {
      const next = this.state.bots[Math.min(index, this.state.bots.length - 1)];
      next.reviewer = true;
    }
    this.state.rooms.forEach((room) => sanitizeRoomRoles(room, this.state.bots));
    this.note(`역할 '${removed.label}(${removed.name})'을 뺐습니다. 이 역할의 지난 발언과 산출물은 그대로 남습니다.`);
    this.emit();
    return true;
  }

  /** 1차 검수 담당 지정 (한 명만) */
  setReviewer(role: RoleId): void {
    const target = this.state.bots.find((b) => b.role === role);
    if (!target) return;
    this.state.bots.forEach((b) => {
      b.reviewer = b.role === role;
    });
    this.emit();
  }

  /** 역할 순서 바꾸기 — 라운드 순서가 곧 이 순서다 */
  moveRole(role: RoleId, delta: -1 | 1): void {
    const index = this.state.bots.findIndex((b) => b.role === role);
    const next = index + delta;
    if (index < 0 || next < 0 || next >= this.state.bots.length) return;
    const [bot] = this.state.bots.splice(index, 1);
    this.state.bots.splice(next, 0, bot);
    this.emit();
  }

  /** 기본 5역할로 초기화 — AI 연결(제공자·모델·키)은 살린다 */
  resetRoles(): void {
    const previous = this.state.bots;
    const bots = DEFAULT_ROLES.map((def) => {
      const keep = previous.find((b) => b.role === def.id);
      const fresh = botFromRole(def);
      if (!keep) return fresh;
      return {
        ...fresh,
        provider: keep.provider,
        model: keep.model,
        apiKey: keep.apiKey,
        baseUrlOverride: keep.baseUrlOverride,
        manualSource: keep.manualSource,
        temperature: keep.temperature,
        maxTokens: keep.maxTokens,
      };
    });
    this.state.bots = bots;
    this.state.rooms.forEach((room) => sanitizeRoomRoles(room, bots));
    this.note("역할을 기본 5역할(모아·벡·프리·큐·셈)로 되돌렸습니다. AI 연결 설정은 유지했습니다.");
    this.emit();
  }

  clearRoomMessages(): void {
    const room = this.room;
    room.messages = [];
    room.artifacts = [];
    room.fileEvents = [];
    room.tasks = [];
    room.turn = 0;
    room.costUsd = 0;
    room.state = "idle";
    room.lastSpeaker = undefined;
    room.nextHint = undefined;
    room.pendingMentions = [];
    room.consecutive = {};
    room.reviewedPaths = [];
    room.reviewAttempts = {};
    room.stopReason = undefined;
    this.emit();
  }
}
