import { describe, expect, it } from "vitest";
import { createDefaultState, normalizeState, parseImportedState, serializeState } from "@/lib/storage";

describe("저장/불러오기", () => {
  it("기본 상태는 5역할 봇과 방 1개", () => {
    const state = createDefaultState();
    expect(state.bots).toHaveLength(5);
    expect(state.bots.map((b) => b.name)).toEqual(["모아", "벡", "프리", "큐", "셈"]);
    expect(state.rooms).toHaveLength(1);
    expect(state.bots.every((b) => b.provider === "demo")).toBe(true);
  });

  it("직렬화 → 가져오기 왕복에서 값이 보존된다", () => {
    const state = createDefaultState();
    state.rooms[0].goal = "리뷰 요약";
    state.bots[0].provider = "groq";
    state.bots[0].model = "llama-3.3-70b-versatile";
    const round = parseImportedState(serializeState(state));
    expect(round.ok).toBe(true);
    if (round.ok) {
      expect(round.state.rooms[0].goal).toBe("리뷰 요약");
      expect(round.state.bots[0].provider).toBe("groq");
      expect(round.state.bots[0].model).toBe("llama-3.3-70b-versatile");
    }
  });

  it("깨진 JSON 은 오류로 돌려준다", () => {
    expect(parseImportedState("{nope").ok).toBe(false);
    expect(parseImportedState("{}").ok).toBe(false);
  });

  it("오래된 저장본에 없는 필드를 보정한다", () => {
    const raw = {
      activeRoomId: "r1",
      bots: [{ role: "plan", name: "모아" }],
      rooms: [{ id: "r1", title: "옛 방", messages: [] }],
    };
    const state = normalizeState(raw);
    expect(state.bots).toHaveLength(5);
    expect(state.bots[1].provider).toBe("demo");
    expect(state.rooms[0].rules.maxTurns).toBe(12);
    expect(state.rooms[0].reviewAttempts).toEqual({});
  });

  it("실행 중으로 저장된 방은 일시정지로 열린다(자동 재개 사고 방지)", () => {
    const state = createDefaultState();
    state.rooms[0].state = "running";
    const normalized = normalizeState(JSON.parse(JSON.stringify(state)));
    expect(normalized.rooms[0].state).toBe("paused");
  });
});
