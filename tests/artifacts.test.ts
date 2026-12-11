import { describe, expect, it } from "vitest";
import { diffCounts, extractArtifacts, nextVersion, stripArtifactBlocks, visibleStreamText } from "@/lib/artifacts";

describe("extractArtifacts", () => {
  it(":::artifact 블록을 종류·제목·경로로 뽑는다", () => {
    const text = `앞말

:::artifact kind="spec" title="수용 기준 6항목" path="spec/ac.md"
# AC
- AC-1
:::

<muri>{"next":"dev"}</muri>`;
    const items = extractArtifacts(text);
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("spec");
    expect(items[0].title).toBe("수용 기준 6항목");
    expect(items[0].path).toBe("spec/ac.md");
    expect(items[0].body).toContain("AC-1");
  });

  it("코드펜스의 title/path 를 파일로 잡는다", () => {
    const text = '설명\n```tsx title="app/ReviewSummary.tsx"\nexport default function A(){ return null }\n```';
    const items = extractArtifacts(text);
    expect(items).toHaveLength(1);
    expect(items[0].path).toBe("app/ReviewSummary.tsx");
    expect(items[0].kind).toBe("code");
    expect(items[0].body).toContain("export default");
  });

  it("파일 주석만 있는 코드펜스도 파일로 잡는다", () => {
    const text = "```ts\n// file: src/sum.ts\nexport const sum = 1;\n```";
    const items = extractArtifacts(text);
    expect(items[0].path).toBe("src/sum.ts");
    expect(items[0].body.startsWith("export")).toBe(true);
  });

  it("경로가 없는 코드펜스는 산출물로 만들지 않는다(잡담 코드)", () => {
    expect(extractArtifacts("```ts\nconst a = 1\n```")).toHaveLength(0);
  });

  it("같은 메시지의 여러 산출물을 모두 잡는다", () => {
    const text = `:::artifact kind="design" title="스펙" path="design/screen.md"
스펙
:::
:::artifact kind="design" title="미리보기" path="design/preview.html" lang="html"
<div>hi</div>
:::`;
    expect(extractArtifacts(text)).toHaveLength(2);
  });
});

describe("채팅 본문 정리", () => {
  it("artifact 블록은 말풍선에서 걷어낸다", () => {
    const text = "본문입니다\n\n:::artifact kind=\"plan\" title=\"x\" path=\"a.md\"\n내용\n:::\n\n끝";
    const stripped = stripArtifactBlocks(text);
    expect(stripped).not.toContain(":::artifact");
    expect(stripped).toContain("본문입니다");
    expect(stripped).toContain("끝");
  });
});

describe("스트리밍 중 본문", () => {
  it("만들어지는 중인 artifact 원문은 숨기고 안내만 남긴다", () => {
    const partial = 'IA는 목록 → 상세입니다.\n\n:::artifact kind="design" title="화면 스펙" path="design/screen.md"\n# 화면 스펙\n- IA';
    const shown = visibleStreamText(partial);
    expect(shown).not.toContain(":::artifact");
    expect(shown).toContain("IA는 목록");
    expect(shown).toContain("작성 중");
  });
  it("닫힌 블록 뒤에 이어지는 말은 보여준다", () => {
    const text = '앞말\n:::artifact kind="code" title="a" path="a.ts"\nconst a=1\n:::\n@벡 이어서';
    const shown = visibleStreamText(text);
    expect(shown).toContain("앞말");
    expect(shown).toContain("@벡 이어서");
    expect(shown).not.toContain("const a=1");
  });
});

describe("diffCounts / 버전", () => {
  it("추가·삭제 줄 수를 센다", () => {
    expect(diffCounts("a\nb\nc", "a\nb\nc")).toEqual({ additions: 0, deletions: 0 });
    expect(diffCounts("a\nb", "a\nb\nc\nd")).toEqual({ additions: 2, deletions: 0 });
    expect(diffCounts("a\nb\nc", "a\nc")).toEqual({ additions: 0, deletions: 1 });
  });

  it("새 파일은 1, 같은 경로는 다음 번호", () => {
    const existing = [
      { path: "a.md", version: 1 },
      { path: "a.md", version: 2 },
      { path: "b.md", version: 1 },
    ];
    expect(nextVersion(existing, "a.md")).toBe(3);
    expect(nextVersion(existing, "b.md")).toBe(2);
    expect(nextVersion(existing, "c.md")).toBe(1);
  });
});
