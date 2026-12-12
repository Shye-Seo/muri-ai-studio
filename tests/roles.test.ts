import { beforeEach, describe, expect, it } from "vitest";
import { MuriEngine } from "@/lib/engine";
import { DEFAULT_ROLES, MAX_ROLES, MIN_ROLES, resetRoleRegistry, roleDef, setRoleRegistry } from "@/lib/roles";
import { decideNext, needsReview, reviewerRole } from "@/lib/orchestrator";
import { createDefaultState, normalizeState, sanitizeRoomRoles } from "@/lib/storage";
import { parseTurnResult } from "@/lib/turn";
import { interpretSteer } from "@/lib/steer";
import { demoBotResponse } from "@/lib/demo";
import type { Artifact, BotConfig, Room } from "@/lib/types";

function makeEngine() {
  return new MuriEngine(createDefaultState(), { instant: true, persist: () => {} });
}

function room(overrides: Partial<Room> = {}): Room {
  return { ...createDefaultState().rooms[0], ...overrides };
}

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

beforeEach(() => {
  resetRoleRegistry();
});

describe("역할 기본값", () => {
  it("기본 5역할은 직책명·아이콘·설명·검수 담당을 갖는다", () => {
    const bots = createDefaultState().bots;
    expect(bots.map((b) => b.label)).toEqual(["기획담당", "개발담당", "화면담당", "운영담당", "경영·영업담당"]);
    expect(bots.every((b) => b.color.startsWith("#") && b.emoji.length >= 1 && b.summary.length > 0)).toBe(true);
    expect(bots.filter((b) => b.reviewer).map((b) => b.role)).toEqual(["ops"]);
    expect(bots.every((b) => b.builtin)).toBe(true);
  });
});

describe("역할 추가", () => {
  it("추가하면 검수 담당 앞에 붙고, 색·이름 자리가 겹치지 않게 잡힌다", () => {
    const engine = makeEngine();
    const before = engine.state.bots.map((b) => b.color);
    const bot = engine.addRole();
    expect(bot).not.toBeNull();
    expect(engine.state.bots).toHaveLength(6);
    expect(engine.state.bots.map((b) => b.role)).toEqual(["plan", "dev", "design", bot!.role, "ops", "biz"]);
    expect(before).not.toContain(bot!.color);
    expect(bot!.builtin).toBe(false);
    expect(bot!.reviewer).toBe(false);
  });

  it("8개를 넘기면 더 추가되지 않는다", () => {
    const engine = makeEngine();
    while (engine.state.bots.length < MAX_ROLES) engine.addRole();
    expect(engine.state.bots).toHaveLength(MAX_ROLES);
    expect(engine.addRole()).toBeNull();
  });

  it("직책명·이름·설명·아이콘·색을 고칠 수 있다", () => {
    const engine = makeEngine();
    const bot = engine.addRole()!;
    engine.updateRole(bot.role, {
      label: "데이터담당",
      short: "데이터",
      name: "다나",
      summary: "지표 정의·집계 쿼리·대시보드 검증",
      emoji: "다",
      color: "#3E7B45",
      soft: "#E6F2E6",
    });
    const saved = engine.state.bots.find((b) => b.role === bot.role)!;
    expect(saved.label).toBe("데이터담당");
    expect(saved.name).toBe("다나");
    expect(saved.summary).toContain("지표");
    expect(saved.emoji).toBe("다");
    expect(saved.color).toBe("#3E7B45");
    expect(roleDef(bot.role).label).toBe("데이터담당");
  });

  it("색은 #RRGGBB 형식만 받는다", () => {
    const engine = makeEngine();
    const bot = engine.addRole()!;
    const color = bot.color;
    engine.updateRole(bot.role, { color: "red" });
    expect(engine.state.bots.find((b) => b.role === bot.role)!.color).toBe(color);
  });
});

describe("역할 삭제와 제한", () => {
  it("2개 밑으로는 못 내린다", () => {
    const engine = makeEngine();
    expect(engine.removeRole("biz")).toBe(true);
    expect(engine.removeRole("design")).toBe(true);
    expect(engine.removeRole("dev")).toBe(true);
    expect(engine.state.bots).toHaveLength(2);
    expect(engine.removeRole("plan")).toBe(false);
    expect(engine.state.bots).toHaveLength(2);
    expect(MIN_ROLES).toBe(2);
  });

  it("검수 담당을 빼면 남은 역할 중 하나가 검수 담당이 된다", () => {
    const engine = makeEngine();
    engine.removeRole("ops");
    const reviewers = engine.state.bots.filter((b) => b.reviewer);
    expect(reviewers).toHaveLength(1);
    expect(reviewers[0].role).not.toBe("ops");
  });

  it("검수 담당은 한 역할만 될 수 있다", () => {
    const engine = makeEngine();
    engine.setReviewer("design");
    expect(engine.state.bots.filter((b) => b.reviewer).map((b) => b.role)).toEqual(["design"]);
  });

  it("뺀 역할을 방이 계속 지목하지 않는다", () => {
    const engine = makeEngine();
    engine.room.pendingMentions = ["biz"];
    engine.room.lastSpeaker = "biz";
    engine.room.nextHint = "biz";
    engine.removeRole("biz");
    expect(engine.room.pendingMentions).toEqual([]);
    expect(engine.room.lastSpeaker).toBeUndefined();
    expect(engine.room.nextHint).toBeNull();
  });
});

describe("역할 순서", () => {
  it("역할 관리에서 올리면 라운드 순서가 바뀐다", () => {
    const engine = makeEngine();
    engine.moveRole("design", -1);
    expect(engine.state.bots.map((b) => b.role).slice(0, 3)).toEqual(["plan", "design", "dev"]);
    const next = decideNext({ room: room({ lastSpeaker: "plan" }), bots: engine.state.bots });
    expect(next.kind === "bot" && next.role).toBe("design");
  });

  it("경영 역할을 빼면 게이트 없이 모든 역할이 순서대로 돈다", () => {
    const engine = makeEngine();
    engine.removeRole("biz");
    const next = decideNext({ room: room({ lastSpeaker: "plan" }), bots: engine.state.bots, declaredNext: "biz" });
    expect(next.kind === "bot" && next.role).toBe("dev");
  });
});

describe("검수 담당 지정", () => {
  it("지정한 역할이 검수하고, 자기 산출물은 스스로 검수하지 않는다", () => {
    const bots: BotConfig[] = createDefaultState().bots;
    bots.forEach((b) => {
      b.reviewer = b.role === "dev";
    });
    expect(reviewerRole("design", bots)).toBe("dev");
    expect(needsReview("design", [art("design")], bots)).toBe(true);
    expect(needsReview("dev", [art("code")], bots)).toBe(false);
    expect(reviewerRole("dev", bots)).not.toBe("dev");
  });
});

describe("기본 5역할로 초기화", () => {
  it("역할 구성은 되돌리고 AI 연결(제공자·키)은 남긴다", () => {
    const engine = makeEngine();
    engine.addRole({ label: "데이터담당" });
    engine.updateRole("plan", { label: "새 기획" });
    const plan = engine.state.bots.find((b) => b.role === "plan")!;
    plan.provider = "groq";
    plan.model = "llama-3.3-70b-versatile";
    plan.apiKey = "gsk-test";

    engine.resetRoles();

    expect(engine.state.bots).toHaveLength(DEFAULT_ROLES.length);
    expect(engine.state.bots.map((b) => b.role)).toEqual(DEFAULT_ROLES.map((d) => d.id));
    expect(engine.state.bots[0].label).toBe("기획담당");
    expect(engine.state.bots[0].name).toBe("모아");
    expect(engine.state.bots[0].provider).toBe("groq");
    expect(engine.state.bots[0].apiKey).toBe("gsk-test");
    expect(engine.state.savedAt).toBeDefined();
  });
});

describe("저장본 호환", () => {
  it("새 형식 저장본은 역할 개수·직책명을 그대로 살린다", () => {
    const state = createDefaultState();
    state.bots = state.bots.slice(0, 3);
    state.bots[0].label = "전략담당";
    state.bots[0].name = "모모";
    const round = normalizeState(JSON.parse(JSON.stringify(state)));
    expect(round.bots).toHaveLength(3);
    expect(round.bots[0].label).toBe("전략담당");
    expect(round.bots[0].name).toBe("모모");
    expect(round.bots.filter((b) => b.reviewer)).toHaveLength(1);
  });

  it("옛 저장본(5역할 고정)은 기본 5역할로 되살린다", () => {
    const raw = {
      activeRoomId: "r1",
      bots: [{ role: "plan", name: "모아" }],
      rooms: [{ id: "r1", title: "옛 방", messages: [] }],
    };
    const state = normalizeState(raw);
    expect(state.bots).toHaveLength(5);
    expect(state.bots.map((b) => b.role)).toEqual(DEFAULT_ROLES.map((d) => d.id));
    expect(state.bots[0].label).toBe("기획담당");
  });

  it("역할이 1개만 저장돼 있으면 최소 2개로 채운다", () => {
    const state = createDefaultState();
    state.bots = [state.bots[0]];
    const round = normalizeState(JSON.parse(JSON.stringify(state)));
    expect(round.bots.length).toBe(MIN_ROLES);
  });

  it("방의 지목·발언자에서 사라진 역할을 지운다", () => {
    const state = createDefaultState();
    const r = state.rooms[0];
    r.pendingMentions = ["ops", "biz"];
    r.lastSpeaker = "biz";
    r.consecutive = { biz: 2, plan: 1 };
    const bots = state.bots.filter((b) => b.role !== "biz");
    sanitizeRoomRoles(r, bots);
    expect(r.pendingMentions).toEqual(["ops"]);
    expect(r.lastSpeaker).toBeUndefined();
    expect(r.consecutive).toEqual({ plan: 1 });
  });
});

describe("이름이 바뀐 역할을 알아본다", () => {
  it("직책명·봇 이름으로 다음 발언자를 찾는다", () => {
    const bots = createDefaultState().bots;
    bots[1].label = "서버담당";
    bots[1].name = "빅";
    bots[1].short = "서버";
    expect(parseTurnResult('<muri>{"next":"서버담당"}</muri>', bots).next).toBe("dev");
    expect(parseTurnResult('<muri>{"next":"빅"}</muri>', bots).next).toBe("dev");
    expect(parseTurnResult("이건 @빅 이 이어서", bots).next).toBe("dev");
  });

  it("한 줄 지시의 대상도 직책명으로 찾는다", () => {
    const bots = createDefaultState().bots;
    bots[0].label = "전략담당";
    bots[0].name = "모모";
    const i = interpretSteer("전략담당 쪽 범위 다시 잡아줘", bots, room());
    expect(i.target).toBe("전략담당(모모)");
  });
});

describe("방을 옮겨도 섞이지 않는다", () => {
  it("진행 중에 새 방을 만들면 새 방은 비어 있고, 이전 방은 멈춘 상태로 남는다", async () => {
    const engine = new MuriEngine(createDefaultState(), { typeMs: 2500, persist: () => {} });
    await engine.sendUser("리뷰 요약 + 구매 흐름 정리");
    const firstRoom = engine.room.id;
    const second = engine.createRoom("둘째 방", "지표 정리");
    await new Promise((r) => setTimeout(r, 400));

    expect(second.messages).toHaveLength(0);
    const previous = engine.state.rooms.find((r) => r.id === firstRoom)!;
    expect(previous.messages.length).toBeGreaterThan(0);
    expect(previous.state).toBe("paused");
  });
});

describe("추가한 역할로도 방이 돈다", () => {
  it("데모 모드에서 새 역할이 자기 차례에 답하고 검수 담당이 검수한다", async () => {
    const engine = makeEngine();
    const bot = engine.addRole()!;
    engine.updateRole(bot.role, { label: "데이터담당", short: "데이터", name: "다나" });

    await engine.sendUser("동네 독서모임 신청 페이지 만들어줘");
    const started = Date.now();
    while (engine.room.state !== "done" && Date.now() - started < 8000) {
      await new Promise((r) => setTimeout(r, 10));
    }

    const spoke = engine.room.messages.filter((m) => m.author === "bot" && m.kind === "chat").map((m) => m.role);
    expect(spoke).toContain("plan");
    expect(spoke).toContain(bot.role);
    expect(engine.room.messages.some((m) => m.kind === "review")).toBe(true);
    const custom = engine.room.messages.find((m) => m.role === bot.role && m.kind === "chat");
    expect(custom?.body).toContain("데이터담당");
  });

  it("새 역할의 데모 답변은 데모 대본이 없다는 걸 숨기지 않는다", () => {
    const text = demoBotResponse({ role: "role_x", name: "다나", label: "데이터담당", goal: "지표 정리", turn: 1, phase: "first" });
    expect(text).toContain("데이터담당");
    expect(text).toContain("데모");
    expect(text).toContain("<muri>");
  });

  it("새 역할을 넣어도 저장/불러오기 왕복에서 그대로 남는다", () => {
    const engine = makeEngine();
    const bot = engine.addRole()!;
    engine.updateRole(bot.role, { label: "데이터담당", name: "다나" });
    const round = normalizeState(JSON.parse(JSON.stringify(engine.state)));
    expect(round.bots).toHaveLength(6);
    expect(round.bots.find((b) => b.role === bot.role)?.label).toBe("데이터담당");
    setRoleRegistry(round.bots);
    expect(roleDef(bot.role).name).toBe("다나");
  });
});
