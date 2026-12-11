import type { Artifact, ArtifactKind, ReviewItem, ReviewResult } from "./types";

function parseAttrs(attrs: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of attrs.matchAll(/([a-zA-Z_][\w-]*)\s*=\s*"([^"]*)"/g)) out[m[1]] = m[2];
  for (const m of attrs.matchAll(/([a-zA-Z_][\w-]*)\s*=\s*'([^']*)'/g)) out[m[1]] = m[2];
  return out;
}

export function parseReview(text: string): ReviewResult | null {
  const block = text.match(/:::review([^\n]*)\n([\s\S]*?)\n:::/);
  let verdict: string | undefined;
  let title = "1차 검수";
  let target: string | undefined;
  let body = "";

  if (block) {
    const attrs = parseAttrs(block[1] ?? "");
    verdict = attrs.verdict?.toUpperCase();
    title = attrs.title ?? title;
    target = attrs.target;
    body = block[2] ?? "";
  } else {
    const inline = text.match(/판정\s*[:：]\s*(PASS|CONDITIONAL|FAIL)/i);
    if (!inline) return null;
    verdict = inline[1].toUpperCase();
    body = text;
  }

  if (verdict !== "PASS" && verdict !== "CONDITIONAL" && verdict !== "FAIL") return null;

  const items: ReviewItem[] = [];
  let request: string | undefined;

  for (const raw of body.split("\n")) {
    const line = raw.trim();
    const item = line.match(/^[-*]\s*\[([xX!>\s])\]\s*(.+)$/);
    if (item) {
      const mark = item[1];
      const rest = item[2];
      const [labelPart, ...restParts] = rest.split("|");
      const evidenceMatch = restParts.join("|").match(/근거\s*[:：]\s*(.+)/);
      items.push({
        status: mark.toLowerCase() === "x" ? "pass" : mark === "!" ? "warn" : "fail",
        label: labelPart.trim(),
        evidence: evidenceMatch ? evidenceMatch[1].trim() : "",
      });
      continue;
    }
    const req = line.match(/^요구\s*[:：]\s*(.+)$/);
    if (req) request = req[1].trim();
  }

  return {
    verdict: verdict as ReviewResult["verdict"],
    title,
    target,
    items,
    request,
  };
}

export interface MechanicalCheck {
  label: string;
  ok: boolean;
  detail?: string;
}

const SECRET_PATTERNS = [
  /sk-[A-Za-z0-9]{16,}/,
  /api[_-]?key\s*[:=]\s*["'][^"']{8,}["']/i,
  /Bearer\s+[A-Za-z0-9._-]{20,}/,
  /AIza[0-9A-Za-z_-]{20,}/,
];

/** 모델 없이 기계적으로 볼 수 있는 것들 — 비밀키 하드코딩, 빈약한 산출물, 미완 표시 */
export function mechanicalChecks(body: string, kind: ArtifactKind): MechanicalCheck[] {
  const checks: MechanicalCheck[] = [];
  const secret = SECRET_PATTERNS.find((re) => re.test(body));
  checks.push({
    label: "비밀키 하드코딩 없음",
    ok: !secret,
    detail: secret ? "키로 보이는 문자열이 본문에 있습니다" : undefined,
  });

  if (kind === "code" || kind === "api" || kind === "schema") {
    checks.push({
      label: "미완 표시(TODO/FIXME) 없음",
      ok: !/\b(TODO|FIXME|XXX)\b/.test(body),
    });
  }
  if (kind === "design" || kind === "spec" || kind === "plan") {
    checks.push({
      label: "상태 4종(빈·로딩·에러·정상) 언급",
      ok: /빈\s*상태|empty/i.test(body) && /에러|error/i.test(body) && /로딩|loading/i.test(body),
    });
    checks.push({
      label: "393 / 1280 반응형 규칙",
      ok: /393/.test(body) && /1280/.test(body),
    });
  }
  const minLen = kind === "code" ? 40 : 120;
  checks.push({ label: `본문 ${minLen}자 이상`, ok: body.trim().length >= minLen });
  return checks;
}

/**
 * 판정마다 근거가 붙어야 한다. 근거 없는 PASS 는 저장을 막고 CONDITIONAL 로 내린다.
 * 기계적 체크에서 하나라도 걸리면 PASS 를 유지할 수 없다.
 */
export function validateReview(review: ReviewResult, checks: MechanicalCheck[] = []): ReviewResult {
  const missingEvidence = review.items.length === 0 || review.items.some((i) => !i.evidence);
  const mechanicalFail = checks.some((c) => !c.ok);
  if (review.verdict !== "PASS") return { ...review, mechanical: checks };
  if (!missingEvidence && !mechanicalFail) return { ...review, mechanical: checks };
  return {
    ...review,
    verdict: "CONDITIONAL",
    downgraded: true,
    mechanical: checks,
    request:
      review.request ??
      (missingEvidence ? "판정마다 근거 위치를 붙여 다시 제출하세요." : "기계적 체크에서 걸린 항목을 먼저 고치세요."),
  };
}

export function reviewStateFromVerdict(verdict: ReviewResult["verdict"]): Artifact["reviewState"] {
  if (verdict === "PASS") return "pass";
  if (verdict === "CONDITIONAL") return "conditional";
  return "fail";
}

export function verdictLabel(verdict: ReviewResult["verdict"]): string {
  if (verdict === "PASS") return "통과";
  if (verdict === "CONDITIONAL") return "조건부";
  return "반려";
}
