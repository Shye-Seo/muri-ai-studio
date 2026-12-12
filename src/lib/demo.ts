import type { Artifact, ReviewResult, RoleId } from "./types";

export interface DemoInput {
  role: RoleId;
  name: string;
  /** 사용자가 지은 직책명 — 기본 5역할이 아닌 역할의 데모 답변에 쓴다 */
  label?: string;
  goal: string;
  turn: number;
  phase: "first" | "revision" | "final";
  directive?: string;
  short?: boolean;
}

function g(goal: string, max = 34): string {
  const clean = (goal || "이번 주 안에 끝낼 작은 기능").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

const PREVIEW_HTML = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>리뷰 요약 · 목록</title>
<style>
  :root{--bg:#F6F1E8;--panel:#FFFCF7;--line:#E7DFD2;--ink:#241F1A;--ink2:#7A6E60;--coral:#E2643F;--amber:#B47A0B;}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);font-family:Pretendard,-apple-system,"Apple SD Gothic Neo",system-ui,sans-serif;font-size:14px;line-height:1.5}
  header{padding:18px 18px 6px}
  h1{font-size:18px;margin:0 0 4px}
  .muted{color:var(--ink2);font-size:12px}
  .sum{display:flex;gap:8px;padding:8px 18px 12px}
  .sum div{flex:1;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px}
  .sum b{display:block;font-size:18px}
  .list{padding:0 18px 24px;display:grid;gap:10px}
  @media(min-width:700px){.list{grid-template-columns:1fr 1fr}}
  .card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px;display:flex;gap:10px}
  .thumb{width:56px;height:56px;border-radius:10px;background:linear-gradient(135deg,#FBE6DE,#EDE9FC);flex:none}
  .row{display:flex;justify-content:space-between;align-items:center;gap:8px}
  .pill{background:#DDF3EE;color:#0F9384;border-radius:999px;padding:1px 8px;font-size:11px}
  .price{color:var(--coral);font-weight:700}
  .bar{height:6px;border-radius:999px;background:#F0E7D9;margin-top:8px;overflow:hidden}
  .bar i{display:block;height:100%;width:72%;background:var(--coral)}
  .empty{margin:0 18px 18px;padding:22px;border:1px dashed var(--line);border-radius:14px;text-align:center;color:var(--ink2)}
</style></head>
<body>
  <header>
    <h1>리뷰 요약</h1>
    <div class="muted">이번 주 128건 · 긍정 72% · 구매 전환 4.8%</div>
  </header>
  <section class="sum">
    <div><span class="muted">긍정 리뷰</span><b>72%</b></div>
    <div><span class="muted">부정 키워드</span><b>배송 지연</b></div>
    <div><span class="muted">재구매</span><b>31%</b></div>
  </section>
  <section class="list">
    <article class="card"><div class="thumb"></div>
      <div style="flex:1">
        <div class="row"><b>무선 이어폰 프로</b><span class="pill">긍정 78%</span></div>
        <div class="muted">음질·착용감 언급 41건</div>
        <div class="bar"><i></i></div>
      </div>
      <div class="price">₩89,000</div>
    </article>
    <article class="card"><div class="thumb"></div>
      <div style="flex:1">
        <div class="row"><b>코튼 오버 셔츠</b><span class="pill">긍정 64%</span></div>
        <div class="muted">배송 지연 언급 12건</div>
        <div class="bar"><i style="width:64%"></i></div>
      </div>
      <div class="price">₩39,000</div>
    </article>
    <article class="card"><div class="thumb"></div>
      <div style="flex:1">
        <div class="row"><b>세라믹 머그 2P</b><span class="pill">긍정 81%</span></div>
        <div class="muted">포장 만족 22건</div>
        <div class="bar"><i style="width:81%"></i></div>
      </div>
      <div class="price">₩18,000</div>
    </article>
  </section>
  <div class="empty"><b>아직 리뷰가 없습니다</b><br />첫 주문이 들어오면 여기에서 요약이 채워집니다.</div>
</body></html>`;

const AC_MD = (goal: string) => `# 수용 기준 — ${goal}

| # | 수용 기준 | 검증 방법 |
| --- | --- | --- |
| AC-1 | 목록에서 상품별 긍정 비율과 부정 키워드가 한 화면에 보인다 | 1280·393 스크린샷 대조 |
| AC-2 | 상품 카드 순서가 '요약 → 가격 → 구매 버튼'이다 | 시안 §2와 구현 DOM 순서 비교 |
| AC-3 | 모바일 393에서 카드가 2열로 접히고 가로 스크롤이 없다 | 393 뷰포트 scrollWidth 검사 |
| AC-4 | 리뷰가 없을 때 빈 상태 문구가 보인다 | 리뷰 0건 시드로 확인 |
| AC-5 | 요약 API가 실패하면 에러 상태와 재시도 버튼이 보인다 | 500 응답 주입 |
| AC-6 | 비밀키·개인정보가 화면과 코드에 없다 | grep 검사 |

## 범위 밖
- 리뷰 작성·수정 (2차)
- 다국어 (2차)`;

const DESIGN_MD = (goal: string, revision: boolean) => `# 화면 스펙 — ${goal}

## 1. IA
- 목록 → 상세 → 구매 확인. 1차는 목록과 상세만.
- 데스크톱 1280: 좌측 필터 236 · 목록 가변 · 요약 패널 348
- 모바일 393: 상단 요약 3칸 + 카드 1열(390 이상 2열)

## 2. 카드 구조 (AC-2 대조 지점)
1. 상품명 + 긍정/부정 배지
2. 요약 문장(리뷰 근거 수)
3. 가격
4. 구매 버튼

## 3. 상태 4종
| 상태 | 화면 |
| --- | --- |
| 정상 | 카드 리스트 + 요약 3칸 |
| 로딩 | 카드 스켈레톤 3개(높이 96) |
| 에러 | "요약을 불러오지 못했습니다" + [다시 시도] |
| 빈 상태 | "아직 리뷰가 없습니다" + 첫 주문 안내 |
${revision ? "\n> v2 — 검수 지적(빈 상태·에러 화면 누락) 반영: §3 에 두 상태를 추가하고 미리보기에도 넣었습니다.\n" : ""}
## 4. 토큰
- 배경 --bg #F6F1E8 · 카드 --panel #FFFCF7 · 포인트 --coral #E2643F
- 제목 Jua 17/1.35 · 본문 Pretendard 14/1.5`;

const API_MD = `# API 명세 — 리뷰 요약

## GET /api/summary?productId=
응답 200
\`\`\`json
{ "productId": "p_102", "total": 128, "positiveRate": 0.72,
  "keywords": [{ "word": "배송 지연", "count": 12 }] }
\`\`\`
- 401 키 없음 / 429 한도 / 5xx 제공자 장애로 구분해 내려준다.
- 캐시 60초. 실패 시 화면은 에러 상태로 전환.`;

const CODE_V1 = `// app/ReviewSummary.tsx
"use client";

const MOCK = [
  { id: "p_102", name: "무선 이어폰 프로", positive: 0.78, price: 89000 },
  { id: "p_207", name: "코튼 오버 셔츠", positive: 0.64, price: 39000 },
];

export default function ReviewSummary() {
  const items = MOCK;
  return (
    <section className="grid gap-3 md:grid-cols-2">
      {items.map((item) => (
        <article key={item.id} className="rounded-2xl border bg-panel p-4">
          <h3 className="font-semibold">{item.name}</h3>
          <p className="text-sm text-ink-3">긍정 {Math.round(item.positive * 100)}%</p>
          <strong className="text-coral">₩{item.price.toLocaleString()}</strong>
          <button className="mt-2 w-full rounded-xl bg-coral text-white">구매</button>
        </article>
      ))}
    </section>
  );
}`;

const CODE_V2 = `// app/ReviewSummary.tsx
"use client";

import { useEffect, useState } from "react";

type Summary = { id: string; name: string; positive: number; price: number };
type LoadState = "loading" | "error" | "empty" | "ready";

export default function ReviewSummary({ productIds }: { productIds: string[] }) {
  const [items, setItems] = useState<Summary[]>([]);
  const [state, setState] = useState<LoadState>("loading");

  async function load() {
    setState("loading");
    try {
      const res = await fetch(\`/api/summary?ids=\${productIds.join(",")}\`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { items: Summary[] };
      setItems(data.items);
      setState(data.items.length ? "ready" : "empty");
    } catch {
      setState("error");
    }
  }

  useEffect(() => { void load(); }, []);

  if (state === "loading") return <Skeleton rows={3} />;
  if (state === "error")
    return (
      <div className="rounded-2xl border border-dashed p-6 text-center">
        <p>요약을 불러오지 못했습니다</p>
        <button onClick={load} className="mt-2 rounded-xl border px-3 py-1.5">다시 시도</button>
      </div>
    );
  if (state === "empty")
    return <div className="rounded-2xl border border-dashed p-6 text-center">아직 리뷰가 없습니다</div>;

  return (
    <section className="grid gap-3 md:grid-cols-2">
      {items.map((item) => (
        <article key={item.id} className="rounded-2xl border bg-panel p-4">
          <h3 className="font-semibold">{item.name}</h3>
          <p className="text-sm text-ink-3">긍정 {Math.round(item.positive * 100)}%</p>
          <strong className="text-coral">₩{item.price.toLocaleString()}</strong>
          <button className="mt-2 w-full rounded-xl bg-coral text-white">구매</button>
        </article>
      ))}
    </section>
  );
}

function Skeleton({ rows }: { rows: number }) {
  return (
    <div className="grid gap-3 md:grid-cols-2" aria-busy>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-24 animate-pulse rounded-2xl border bg-panel" />
      ))}
    </div>
  );
}`;

const QUOTE_MD = (goal: string) => `# 견적 — ${goal}

| 항목 | 수량 | 단가(원) | 합계(원) |
| --- | --- | --- | --- |
| 기획·AC 정리 | 1 | 300,000 | 300,000 |
| 화면 스펙(상태 4종) | 1 | 400,000 | 400,000 |
| 구현(목록·상세) | 1 | 1,600,000 | 1,600,000 |
| 1차 검수·수정 2회 | 1 | 300,000 | 300,000 |
| **합계** | | | **2,600,000** |

## 판단
- 범위를 '읽고 판단'까지로 줄이면 2,600,000원, 리뷰 작성까지 넣으면 +900,000원.
- 수익성: 월 3건 수주 기준 손익분기 2건. 2건 미만이면 화면 스펙을 템플릿으로 재사용한다.
- 고객 관점: 구매 버튼 위치가 바뀌면 전환율이 먼저 움직인다. 여기부터 검증하는 게 싸다.`;

export function demoBotResponse(input: DemoInput): string {
  const goal = g(input.goal);
  const shortNote = input.short ? "\n\n(요청대로 3줄로 줄였습니다)" : "";
  const directiveNote = input.directive
    ? `지시 반영: "${input.directive.slice(0, 40)}" — 이 기준을 먼저 적용했습니다.\n\n`
    : "";

  switch (input.role) {
    case "plan":
      return `${directiveNote}목표를 작업 3개와 수용 기준 6개로 쪼갰습니다. 오늘 정할 것은 범위뿐입니다.

- 범위: ${goal} — 1차는 '읽고 판단'까지, 리뷰 작성은 뺍니다.
- 화면: 목록 · 상세 · 빈 상태 · 에러 4개 상태.
- 검수: 개발·화면 산출물은 큐가 1차, 사람은 마지막 1회만 봅니다.

@프리 IA와 상태 4종 스펙부터. @벡 구현은 그 다음입니다.${shortNote}

:::artifact kind="spec" title="수용 기준(AC) 6항목" path="spec/ac.md"
${AC_MD(goal)}
:::
<muri>{"next":"design","task":{"title":"수용 기준 확정","status":"done"}}</muri>`;

    case "design": {
      const revision = input.phase === "revision";
      return `${directiveNote}${
        revision
          ? "검수 지적 1건 반영했습니다. 빈 상태·에러 화면을 스펙과 미리보기에 추가하고, 393에서 2열 접힘을 유지했습니다."
          : "IA는 목록 → 상세 2단으로 잡았습니다. 393은 카드 2열, 1280은 3단입니다. 카드 안 순서는 요약 → 가격 → 구매 버튼으로 고정합니다."
      }${shortNote}

:::artifact kind="design" title="화면 스펙 · 상태 4종${revision ? " v2" : ""}" path="design/screen.md"
${DESIGN_MD(goal, revision)}
:::
:::artifact kind="design" title="미리보기 · 목록 화면${revision ? " v2" : ""}" path="design/preview.html" lang="html"
${PREVIEW_HTML}
:::
@벡 이 구조와 상태 4종 기준으로 구현해줘.${revision ? " (검수 요구 반영 완료)" : ""}
<muri>{"next":"dev","task":{"title":"${revision ? "빈 상태·에러 화면 추가" : "화면 스펙·미리보기"}","status":"${revision ? "done" : "doing"}"}}</muri>`;
    }

    case "dev": {
      const revision = input.phase === "revision";
      return `${directiveNote}${
        revision
          ? "지적 반영했습니다. 목 데이터를 걷어내고 props로 주입, 불러오기 실패·빈 상태를 추가했습니다. API 명세도 실패 코드를 명시했습니다."
          : "구조는 Next.js 단일 앱 + localStorage. 요약은 /api/summary 하나로 받습니다. 카드 순서는 시안 §2 그대로입니다."
      }${shortNote}

:::artifact kind="api" title="API 명세 · 리뷰 요약" path="api/summary.md"
${API_MD}
:::
:::artifact kind="code" title="요약 카드 컴포넌트${revision ? " v2" : ""}" path="app/ReviewSummary.tsx" lang="tsx"
${revision ? CODE_V2 : CODE_V1}
:::
<muri>{"next":"ops","task":{"title":"${revision ? "실패·빈 상태 처리" : "요약 카드 구현"}","status":"${revision ? "done" : "doing"}"}}</muri>`;
    }

    case "biz":
      return `${directiveNote}금액부터 정리했습니다. 이 범위면 260만원, 리뷰 작성까지 넣으면 350만원입니다.
고객 입장에서는 구매 버튼 위치가 전환율을 먼저 바꿉니다. 여기부터 검증하는 게 가장 쌉니다.${shortNote}

:::artifact kind="quote" title="견적 · 수익성" path="quote/estimate.md"
${QUOTE_MD(goal)}
:::
<muri>{"next":"ops","task":{"title":"견적·수익성 검토","status":"done"}}</muri>`;

    case "ops":
      return `이번 라운드 정리입니다.

- AC 6개 중 6개 충족 · 검수 2건 통과 · 남은 턴 ${Math.max(0, 12 - input.turn)}.
- 남은 위험 1개: 요약 API 실패 시 문구가 아직 임시입니다(운영 문구 확정 필요).
- 다음: 사람 승인 1회면 1차 구현은 닫을 수 있습니다.${shortNote}

<muri>{"next":null,"task":{"title":"1차 검수 통과","status":"done"}}</muri>`;

    default: {
      const who = input.label || input.name;
      return `${directiveNote}${who} 자리에서 볼 것만 적었습니다.

- 목표(${goal})에서 ${who}가 먼저 확인할 것: 범위 밖 요구가 섞였는지, 빠진 조건이 있는지.
- 데모 모드라 기본 5역할 밖의 역할은 긴 대본이 없습니다. AI를 연결하면 이 역할의 프롬프트대로 답합니다.${shortNote}

<muri>{"next":null,"task":{"title":"${who} 검토","status":"done"}}</muri>`;
    }
  }
}

/** 운영담당 1차 검수 — 근거 있는 판정만 낸다 */
export function demoReviewResponse(opts: {
  target: Artifact;
  revision: boolean;
  goal: string;
}): { text: string; review: ReviewResult } {
  const { target, revision } = opts;
  const isDesign = target.kind === "design";
  const path = target.path;

  if (!revision) {
    const review: ReviewResult = isDesign
      ? {
          verdict: "CONDITIONAL",
          title: "1차 검수 · 화면 스펙 v1",
          target: path,
          items: [
            { status: "pass", label: "구매 버튼 아래·모바일 2열 접힘 (AC-2, AC-3)", evidence: `${path} §2, §3` },
            { status: "pass", label: "393 / 1280 반응형 규칙 명시 (AC-3)", evidence: `${path} §1` },
            { status: "warn", label: "빈 상태·에러 화면 누락 (AC-4, AC-5)", evidence: `${path} §4 — 상태 4종 중 2종 없음` },
          ],
          request: "빈 상태·에러 화면 2장을 스펙과 미리보기에 추가해 다시 제출",
        }
      : {
          verdict: "CONDITIONAL",
          title: "1차 검수 · 구현 v1",
          target: path,
          items: [
            { status: "pass", label: "카드 순서 요약 → 가격 → 구매 (AC-2)", evidence: `${path}:18-24` },
            { status: "warn", label: "요약 데이터가 컴포넌트에 하드코딩", evidence: `${path}:4-8 MOCK 상수` },
            { status: "warn", label: "불러오기 실패·빈 상태 없음 (AC-4, AC-5)", evidence: `${path}:12 — 분기 없음` },
          ],
          request: "데이터를 props/API로 주입하고 실패·빈 상태 분기를 추가",
        };
    return {
      review,
      text: `검수 결과 **조건부 통과**입니다. AC 6개 중 2개가 아직 근거를 못 댔습니다. 고칠 항목만 적었습니다 — ${review.request}. 검수 응답은 600토큰 이내로 줄였습니다.

:::review verdict="CONDITIONAL" title="${review.title}" target="${path}"
${review.items.map((i) => `- [${i.status === "pass" ? "x" : "!"}] ${i.label} | 근거: ${i.evidence}`).join("\n")}
요구: ${review.request}
:::
<muri>{"next":"${isDesign ? "design" : "dev"}","task":{"title":"1차 검수 · 수정 요구","status":"blocked"}}</muri>`,
    };
  }

  const review: ReviewResult = isDesign
    ? {
        verdict: "PASS",
        title: "1차 검수 · 화면 스펙 v2",
        target: path,
        items: [
          { status: "pass", label: "빈 상태·에러 화면 추가 확인 (AC-4, AC-5)", evidence: `${path} §3 — 상태 4종` },
          { status: "pass", label: "미리보기에 빈 상태 블록 반영", evidence: "design/preview.html .empty" },
          { status: "pass", label: "393 2열 접힘 유지 (AC-3)", evidence: `${path} §1` },
        ],
        request: "다음 단계(구현)로 넘겨도 됩니다",
      }
    : {
        verdict: "PASS",
        title: "1차 검수 · 구현 v2",
        target: path,
        items: [
          { status: "pass", label: "목 데이터 제거, props/API 주입 (AC-2)", evidence: `${path}:7-20` },
          { status: "pass", label: "실패·빈 상태 분기 추가 (AC-4, AC-5)", evidence: `${path}:27-36` },
          { status: "pass", label: "비밀키 하드코딩 없음 (AC-6)", evidence: `${path} 전체 grep` },
        ],
        request: "통과 — 사람 승인 1회만 남았습니다",
      };

  return {
    review,
    text: `수정 반영 확인했습니다. **통과**입니다. 지적 2건 모두 근거가 붙어 해소됐고, 새로 생긴 위험은 없습니다.

:::review verdict="PASS" title="${review.title}" target="${path}"
${review.items.map((i) => `- [x] ${i.label} | 근거: ${i.evidence}`).join("\n")}
요구: ${review.request}
:::
<muri>{"next":"ops","task":{"title":"${isDesign ? "화면 스펙" : "구현"} 1차 검수 통과","status":"done"}}</muri>`,
  };
}

export function demoManualAnswer(source: string, role: RoleId, goal: string): string {
  const g2 = goal.slice(0, 24);
  return `${source}에서 받은 답을 그대로 옮겼습니다. (수동 브릿지 기록)

${role === "biz" ? "범위를 줄이면 2,200,000원, 지금 범위면 2,600,000원입니다. 고객은 구매 버튼 위치를 먼저 봅니다." : `${g2} 기준으로 보면 1차는 '읽고 판단'까지가 맞습니다. 다음 발언자는 정해 두지 않았습니다.`}

<muri>{"next":null,"task":{"title":"${source} 답변 반영","status":"done"}}</muri>`;
}

export const DEMO_PREVIEW = PREVIEW_HTML;
