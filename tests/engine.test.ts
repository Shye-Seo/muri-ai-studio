import { describe, expect, it } from "vitest";
import { MuriEngine } from "@/lib/engine";
import { createDefaultState } from "@/lib/storage";
import { demoBotResponse } from "@/lib/demo";
import { parseTurnResult } from "@/lib/turn";
import type { RoleId } from "@/lib/types";

function makeEngine(overrides: ConstructorParameters<typeof MuriEngine>[1] = {}) {
  const state = createDefaultState();
  return new MuriEngine(state, { instant: true, persist: () => {}, ...overrides });
}

async function waitFor(check: () => boolean, timeout = 8000): Promise<void> {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeout) throw new Error("waitFor 시간 초과");
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe("데모 모드 전체 실행", () => {
  it("한 줄 목표로 5역할이 순서대로 돌고, 검수·자료함·작업 보드가 채워진 뒤 스스로 닫힌다", async () => {
    const engine = makeEngine();
    await engine.sendUser("리뷰 요약 + 구매 흐름 정리");
    await waitFor(() => engine.room.state === "done");

    const room = engine.room;
    const bots = room.messages.filter((m) => m.author === "bot" && m.kind === "chat");
    const roles = bots.map((m) => m.role);
    expect(roles[0]).toBe("plan");
    expect(roles).toContain("design");
    expect(roles).toContain("dev");
    expect(roles).toContain("ops");
    expect(room.turn).toBeGreaterThanOrEqual(5);
    expect(room.turn).toBeLessThanOrEqual(room.rules.maxTurns);

    const reviews = room.messages.filter((m) => m.kind === "review");
    expect(reviews.length).toBeGreaterThanOrEqual(2);
    const verdicts = reviews.map((m) => m.meta.review?.verdict);
    expect(verdicts).toContain("CONDITIONAL");
    expect(verdicts).toContain("PASS");
    reviews.forEach((m) => {
      expect(m.meta.review?.items.length).toBeGreaterThan(0);
      expect(m.meta.review?.items.every((i) => i.evidence)).toBe(true);
    });

    const paths = room.artifacts.map((a) => a.path);
    expect(paths).toContain("spec/ac.md");
    expect(paths).toContain("design/screen.md");
    expect(paths).toContain("design/preview.html");
    expect(paths).toContain("app/ReviewSummary.tsx");
    const screenVersions = room.artifacts.filter((a) => a.path === "design/screen.md");
    expect(screenVersions.length).toBe(2);
    expect(screenVersions[1].version).toBe(2);
    expect(screenVersions[1].body).not.toBe(screenVersions[0].body);
    expect(screenVersions[1].body).toContain("빈 상태·에러 화면");
    const screenEvents = room.fileEvents.filter((e) => e.path === "design/screen.md");
    expect(screenEvents[1].additions + screenEvents[1].deletions).toBeGreaterThan(0);
    expect(screenVersions[0].reviewState).toBe("conditional");
    expect(screenVersions[1].reviewState).toBe("pass");

    expect(room.fileEvents.length).toBeGreaterThanOrEqual(room.artifacts.length - reviews.length);
    expect(room.tasks.some((t) => t.title === "수용 기준 확정" && t.status === "done")).toBe(true);
    expect(room.costUsd).toBe(0);
  });

  it("같은 방에서 멈추면 턴이 더 늘지 않는다", async () => {
    const engine = makeEngine();
    await engine.sendUser("가계부 앱 1차 화면");
    await waitFor(() => engine.room.state === "done");
    const before = engine.room.turn;
    await engine.stop();
    await new Promise((r) => setTimeout(r, 40));
    expect(engine.room.turn).toBe(before);
  });
});

describe("즉시 중단", () => {
  it("응답을 기다리는 중에 중단하면 그 턴은 기록되지 않고 멈춘다", async () => {
    const engine = makeEngine({
      transport: async () => {
        await new Promise((r) => setTimeout(r, 80));
        return { text: "늦게 도착한 답" };
      },
    });
    const plan = engine.state.bots.find((b) => b.role === "plan")!;
    engine.updateBot(plan.id, { provider: "groq", model: "llama-3.1-8b-instant", apiKey: "test-key" });

    await engine.sendUser("테스트");
    await new Promise((r) => setTimeout(r, 20));
    await engine.stop();
    await new Promise((r) => setTimeout(r, 160));

    const room = engine.room;
    expect(room.state).toBe("paused");
    expect(room.messages.filter((m) => m.author === "bot" && m.kind === "chat" && m.state === "done")).toHaveLength(0);
    expect(room.messages.some((m) => m.state === "cancelled")).toBe(true);
  });
});

describe("중단하고 바로 말하기", () => {
  it("한 줄 지시는 '이렇게 이해했습니다' 카드로 대기하고, 확정하면 그 지시로 다시 시작한다", async () => {
    const engine = makeEngine();
    await engine.sendUser("리뷰 요약");
    await waitFor(() => engine.room.state === "done");

    await engine.steer("너무 길어. 3줄로 줄이고 화면부터 다시");
    const room = engine.room;
    expect(room.state).toBe("paused");
    const steerMsg = room.messages.find((m) => m.kind === "steer")!;
    expect(steerMsg.meta.steerStatus).toBe("pending");
    expect(steerMsg.meta.interpretation?.scope).toContain("분량 축소");

    const turnsBefore = room.turn;
    await engine.confirmSteer(steerMsg.id);
    await waitFor(() => room.turn > turnsBefore);
    expect(room.steerDirective).toContain("3줄");
    expect(room.turn).toBeGreaterThan(turnsBefore);
  });

  it("빠른 칩은 확인 없이 바로 반영된다", async () => {
    const engine = makeEngine();
    await engine.sendUser("리뷰 요약");
    await waitFor(() => engine.room.state === "done");
    await engine.quickAction("too_long");
    const steerMsg = engine.room.messages.filter((m) => m.kind === "steer").slice(-1)[0];
    expect(steerMsg.meta.steerStatus).toBe("confirmed");
    expect(engine.room.steerDirective).toContain("3줄");
  });
});

describe("수동 브릿지 (피클·뮤즈 바통 터치)", () => {
  it("브릿지 봇 차례가 되면 멈추고 질문 프롬프트를 만들고, 답을 붙이면 그 봇 발언으로 기록하고 다음 봇으로 넘어간다", async () => {
    const engine = makeEngine();
    const plan = engine.state.bots.find((b) => b.role === "plan")!;
    engine.updateBot(plan.id, { provider: "manual_bridge", model: "피클", manualSource: "피클" });

    await engine.sendUser("견적과 범위 정리");
    await waitFor(() => engine.room.state === "awaiting_manual");

    const req = engine.room.messages.find((m) => m.kind === "manual_request")!;
    expect(req.state).toBe("awaiting_manual");
    expect(req.meta.manualSource).toBe("피클");
    expect(req.meta.manualPrompt).toContain("기획담당");
    expect(req.meta.manualPrompt).toContain("견적과 범위 정리");
    expect(req.meta.manualPrompt).toContain("<muri>");

    await engine.submitManual(req.id, "피클 답변: 1차는 읽고 판단까지, 견적은 260만원입니다.");
    await waitFor(() => engine.room.messages.some((m) => m.role === "plan" && m.meta.manual));

    const manualMsg = engine.room.messages.find((m) => m.role === "plan" && m.meta.manual)!;
    expect(manualMsg.author).toBe("bot");
    expect(manualMsg.body).toContain("260만원");
    expect(engine.room.state).not.toBe("awaiting_manual");

    await waitFor(() => engine.room.messages.some((m) => m.author === "bot" && m.role !== "plan"), 8000);
    expect(engine.room.turn).toBeGreaterThanOrEqual(2);
  });

  it("건너뛰기를 누르면 대기에서 풀리고 다음 봇이 말한다", async () => {
    const engine = makeEngine();
    const plan = engine.state.bots.find((b) => b.role === "plan")!;
    engine.updateBot(plan.id, { provider: "manual_bridge", model: "뮤즈", manualSource: "뮤즈" });
    await engine.sendUser("동네 독서모임 신청 페이지");
    await waitFor(() => engine.room.state === "awaiting_manual");
    const req = engine.room.messages.find((m) => m.kind === "manual_request")!;
    await engine.skipManual(req.id);
    await waitFor(() => engine.room.messages.some((m) => m.author === "bot" && m.role !== "plan"));
    expect(engine.room.lastSpeaker).not.toBe("plan");
  });
});

describe("호출 실패", () => {
  it("401 은 키 오류로 표시하고 자동 진행을 멈춘다", async () => {
    const engine = makeEngine();
    const plan = engine.state.bots.find((b) => b.role === "plan")!;
    engine.updateBot(plan.id, { provider: "openai", model: "gpt-4.1-mini", apiKey: "" });
    await engine.sendUser("테스트");
    // apiKey 가 비면 서버에서 401 로 돌려주지만 키가 없으면 transport 가 바로 오류를 낸다
    await waitFor(() => engine.room.state === "paused");
    expect(engine.room.messages.some((m) => m.meta.error)).toBe(true);
  });
});

describe("사람이 검수 판정을 뒤집기", () => {
  it("조건부 검수를 사람이 통과로 확정하면 대상 산출물 상태가 pass 가 된다", async () => {
    const engine = makeEngine();
    await engine.sendUser("리뷰 요약");
    await waitFor(() => engine.room.state === "done");
    const reviewMsg = engine.room.messages.find((m) => m.kind === "review" && m.meta.review?.verdict === "CONDITIONAL")!;
    expect(reviewMsg).toBeTruthy();
    const reviewArtifact = engine.room.artifacts.find((a) => reviewMsg.meta.artifactIds?.[0] === a.id)!;
    const target = engine.room.artifacts.find((a) => a.id === reviewArtifact.reviewOf)!;
    engine.humanReviewDecision(reviewMsg.id, "pass");
    expect(reviewMsg.meta.review?.verdict).toBe("PASS");
    expect(target.reviewState).toBe("pass");
  });
});

describe("데모 대본 자체 검증", () => {
  it("5역할 모두 <muri> 구조를 갖고, 협업 규칙(운영 담당 마지막 정리)과 맞는다", () => {
    const roles: RoleId[] = ["plan", "design", "dev", "ops", "biz"];
    const bots = createDefaultState().bots;
    for (const role of roles) {
      const text = demoBotResponse({ role, name: role, goal: "리뷰 요약", turn: 3, phase: "first" });
      const parsed = parseTurnResult(text, bots);
      expect(parsed.hasProtocol).toBe(true);
      expect(parsed.say.length).toBeGreaterThan(20);
    }
    const ops = parseTurnResult(demoBotResponse({ role: "ops", name: "큐", goal: "g", turn: 6, phase: "final" }), bots);
    expect(ops.next).toBeNull();
    expect(ops.task?.status).toBe("done");
  });
});
