import { describe, expect, it } from "vitest";
import { mechanicalChecks, parseReview, validateReview } from "@/lib/review";

const PASS_TEXT = `수정 반영 확인했습니다.

:::review verdict="PASS" title="1차 검수 · 구현 v2" target="app/ReviewSummary.tsx"
- [x] 빈 상태 분기 추가 | 근거: app/ReviewSummary.tsx:31
- [x] 비밀키 하드코딩 없음 | 근거: app/ReviewSummary.tsx 전체
:::
<muri>{"next":"ops","task":"x"}</muri>`;

const NO_EVIDENCE = `:::review verdict="PASS" title="1차 검수 · 화면"
- [x] 보기 좋습니다
- [x] 문제 없습니다
:::`;

describe("parseReview", () => {
  it(":::review 블록의 판정·항목·근거·요구를 읽는다", () => {
    const review = parseReview(PASS_TEXT);
    expect(review?.verdict).toBe("PASS");
    expect(review?.title).toBe("1차 검수 · 구현 v2");
    expect(review?.target).toBe("app/ReviewSummary.tsx");
    expect(review?.items).toHaveLength(2);
    expect(review?.items[0]).toEqual({
      status: "pass",
      label: "빈 상태 분기 추가",
      evidence: "app/ReviewSummary.tsx:31",
    });
  });

  it("조건부·반려 표시를 읽는다", () => {
    const text = `:::review verdict="CONDITIONAL" title="1차 검수" target="design/screen.md"
- [x] 순서 일치 | 근거: §2
- [!] 빈 상태 없음 | 근거: §4 (없음)
요구: 빈 상태 2장 추가
:::`;
    const review = parseReview(text);
    expect(review?.verdict).toBe("CONDITIONAL");
    expect(review?.items[1].status).toBe("warn");
    expect(review?.request).toBe("빈 상태 2장 추가");
  });

  it("블록 대신 '판정: PASS' 문장도 읽는다", () => {
    expect(parseReview("판정: FAIL — 다시 하세요")?.verdict).toBe("FAIL");
  });

  it("검수 형식이 없으면 null", () => {
    expect(parseReview("그냥 잡담입니다")).toBeNull();
  });
});

describe("validateReview — 근거 없는 PASS 금지", () => {
  it("근거가 다 붙은 PASS 는 그대로 통과", () => {
    const review = parseReview(PASS_TEXT)!;
    const checks = mechanicalChecks("export default function X(){ return <div /> }", "code");
    const validated = validateReview(review, checks);
    expect(validated.verdict).toBe("PASS");
    expect(validated.downgraded).toBeFalsy();
  });

  it("근거가 없으면 PASS 를 CONDITIONAL 로 내린다", () => {
    const review = parseReview(NO_EVIDENCE)!;
    const validated = validateReview(review, []);
    expect(validated.verdict).toBe("CONDITIONAL");
    expect(validated.downgraded).toBe(true);
    expect(validated.request).toContain("근거");
  });

  it("기계적 체크가 걸리면 PASS 를 유지하지 못한다", () => {
    const review = parseReview(PASS_TEXT)!;
    const checks = mechanicalChecks('const apiKey = "sk-super-secret-key-1234567890";', "code");
    const validated = validateReview(review, checks);
    expect(checks.some((c) => !c.ok)).toBe(true);
    expect(validated.verdict).toBe("CONDITIONAL");
  });
});

describe("mechanicalChecks", () => {
  it("비밀키 하드코딩을 잡는다", () => {
    const checks = mechanicalChecks('const key = "AIzaSyD-abcdefghijklmnopqrstuvwxyz123456";', "code");
    expect(checks.find((c) => c.label.includes("비밀키"))?.ok).toBe(false);
  });
  it("디자인 문서의 상태 4종·반응형 규칙을 확인한다", () => {
    const body = "빈 상태 / 로딩 / 에러 / 정상. 393 과 1280 규칙. ".repeat(6);
    const checks = mechanicalChecks(body, "design");
    expect(checks.filter((c) => c.ok).length).toBe(checks.length);
  });
});
