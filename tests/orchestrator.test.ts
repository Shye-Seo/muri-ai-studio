import { describe, expect, it } from "vitest";
import { createDefaultState, createRoom } from "@/lib/storage";
import { decideNext, needsReview, reviewerRole, shouldInviteBiz, reviewTarget } from "@/lib/orchestrator";
import type { Artifact, Room } from "@/lib/types";

function room(overrides: Partial<Room> = {}): Room {
  return { ...createRoom("t", "g"), ...overrides };
}

const bots = createDefaultState().bots;

describe("decideNext", () => {
  it("빈 방에서는 기획담당부터 시작한다", () => {
    const d = decideNext({ room: room(), bots });
    expect(d).toEqual({ kind: "bot", role: "plan", reason: "라운드 순서" });
  });

  it("사용자 @멘션이 있으면 그 봇이 먼저다", () => {
    const d = decideNext({ room: room({ pendingMentions: ["dev"], lastSpeaker: "plan" }), bots });
    expect(d.kind === "bot" && d.role).toBe("dev");
  });

  it("직전 봇의 지목을 따른다", () => {
    const d = decideNext({ room: room({ lastSpeaker: "plan" }), bots, declaredNext: "design" });
    expect(d.kind === "bot" && d.role).toBe("design");
    expect(d.kind === "bot" && d.reason).toBe("직전 봇이 지목");
  });

  it("같은 봇이 연속 한도(2)를 넘겨 자기를 지목하면 무시하고 다음 역할로 간다", () => {
    const d = decideNext({
      room: room({ lastSpeaker: "dev", consecutive: { dev: 2 }, nextHint: "dev" }),
      bots,
      declaredNext: "dev",
    });
    expect(d.kind === "bot" && d.role).not.toBe("dev");
  });

  it("경영·영업은 기획 확정 전에는 불리지 않는다", () => {
    const d = decideNext({ room: room({ lastSpeaker: "plan", pendingMentions: [] }), bots, declaredNext: "biz" });
    expect(d.kind === "bot" && d.role).not.toBe("biz");
  });

  it("수용 기준이 생기면 경영이 한 번 불린다", () => {
    const spec = {
      id: "a1",
      roomId: "r",
      kind: "spec",
      title: "AC",
      path: "spec/ac.md",
      version: 1,
      body: "x",
      turn: 1,
      reviewState: "none",
      createdAt: new Date().toISOString(),
    } as Artifact;
    const r = room({ artifacts: [spec], lastSpeaker: "plan" });
    expect(shouldInviteBiz(r)).toBe(true);
  });

  it("음소거한 봇은 건너뛴다", () => {
    const muted = bots.map((b) => (b.role === "dev" ? { ...b, muted: true } : b));
    const d = decideNext({ room: room({ lastSpeaker: "plan" }), bots: muted });
    expect(d.kind === "bot" && d.role).toBe("design");
  });
});

describe("검수 규칙", () => {
  const art = (kind: Artifact["kind"]): Artifact =>
    ({
      id: `a-${kind}`,
      roomId: "r",
      kind,
      title: kind,
      path: `p/${kind}`,
      version: 1,
      body: "",
      turn: 1,
      reviewState: "none",
      createdAt: new Date().toISOString(),
    }) as Artifact;

  it("개발·화면 산출물은 검수 대상", () => {
    expect(needsReview("design", [art("design")])).toBe(true);
    expect(needsReview("dev", [art("code")])).toBe(true);
    expect(needsReview("plan", [art("spec")])).toBe(false);
  });

  it("운영담당 산출물은 기획담당이 대신 검수한다(자기 검수 금지)", () => {
    expect(reviewerRole("ops")).toBe("plan");
    expect(reviewerRole("design")).toBe("ops");
  });

  it("여러 산출물 중 화면/코드를 먼저 검수한다", () => {
    expect(reviewTarget([art("api"), art("design")])?.kind).toBe("design");
  });
});
