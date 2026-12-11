import { describe, expect, it } from "vitest";
import { parseTurnResult, similarity, isNoProgress } from "@/lib/turn";
import { createDefaultState } from "@/lib/storage";

const bots = createDefaultState().bots;

describe("parseTurnResult", () => {
  it("muri 태그의 next 를 역할로 읽고 본문에서 떼어낸다", () => {
    const text = "AC 6개 확정했습니다.\n\n<muri>{\"next\":\"design\",\"task\":{\"title\":\"AC 확정\",\"status\":\"done\"}}</muri>";
    const parsed = parseTurnResult(text, bots);
    expect(parsed.next).toBe("design");
    expect(parsed.task).toEqual({ id: undefined, title: "AC 확정", status: "done" });
    expect(parsed.say).toBe("AC 6개 확정했습니다.");
    expect(parsed.hasProtocol).toBe(true);
  });

  it("봇 이름·역할 이름을 역할 id 로 바꾼다", () => {
    expect(parseTurnResult('<muri>{"next":"프리"}</muri>', bots).next).toBe("design");
    expect(parseTurnResult('<muri>{"next":"dev"}</muri>', bots).next).toBe("dev");
    expect(parseTurnResult('<muri>{"next":null}</muri>', bots).next).toBeNull();
  });

  it("구조가 없으면 @멘션으로 다음 발언자를 추론한다", () => {
    const parsed = parseTurnResult("구조는 @벡 이 이어서 잡아줘. @프리 는 나중.", bots);
    expect(parsed.next).toBe("dev");
    expect(parsed.hasProtocol).toBe(false);
  });

  it("깨진 JSON 은 구조 없음으로 처리하고 본문을 잃지 않는다", () => {
    const parsed = parseTurnResult("본문입니다\n<muri>{next:design}</muri>", bots);
    expect(parsed.next).toBeNull();
    expect(parsed.say).toContain("본문입니다");
  });

  it("```json 펜스의 구조도 읽는다", () => {
    const parsed = parseTurnResult('작업 끝\n```json\n{"next":"ops","task":{"title":"구현","status":"done"}}\n```', bots);
    expect(parsed.next).toBe("ops");
    expect(parsed.say).toBe("작업 끝");
  });
});

describe("무진전 감지", () => {
  it("같은 문장이 반복되면 유사도가 높다", () => {
    expect(similarity("범위를 줄이고 화면부터 봅니다", "범위를 줄이고 화면부터 봅니다")).toBe(1);
  });
  it("거의 같은 결론 3개 + 작업 변화 없음이면 무진전", () => {
    const bodies = ["화면부터 보는 게 좋습니다 결과", "화면부터 보는 게 좋습니다 결과", "화면부터 보는 게 좋습니다 결과"];
    expect(isNoProgress(bodies, "a:done", "a:done")).toBe(true);
    expect(isNoProgress(bodies, "a:done", "a:doing")).toBe(false);
  });
  it("다른 내용이면 무진전이 아니다", () => {
    expect(isNoProgress(["API 부터", "화면 시안", "견적 계산"], "a:done", "a:done")).toBe(false);
  });
});
