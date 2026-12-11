import type { ArtifactKind } from "./types";

export interface ExtractedArtifact {
  kind: ArtifactKind;
  title: string;
  path: string;
  body: string;
  language?: string;
}

const KIND_SET: ArtifactKind[] = [
  "plan",
  "spec",
  "api",
  "schema",
  "design",
  "code",
  "quote",
  "review",
  "status",
  "ref",
];

function parseAttrs(attrs: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of attrs.matchAll(/([a-zA-Z_][\w-]*)\s*=\s*"([^"]*)"/g)) out[m[1]] = m[2];
  for (const m of attrs.matchAll(/([a-zA-Z_][\w-]*)\s*=\s*'([^']*)'/g)) out[m[1]] = m[2];
  return out;
}

export function detectKind(path: string, language?: string, explicit?: string): ArtifactKind {
  if (explicit && (KIND_SET as string[]).includes(explicit)) return explicit as ArtifactKind;
  const p = path.toLowerCase();
  const ext = p.includes(".") ? p.split(".").pop() ?? "" : "";
  const codeExt = ["tsx", "ts", "jsx", "js", "mjs", "sql", "py", "go", "java", "json", "sh", "rb", "php"];
  const docExt = ["md", "txt", ""];

  // 확장자가 코드면 이름보다 먼저 코드다 (app/ReviewSummary.tsx 는 검수가 아니라 코드)
  if (codeExt.includes(ext)) return ext === "sql" ? "schema" : "code";
  if (ext === "html" || ext === "css" || ext === "png" || ext === "svg") return "design";

  if (docExt.includes(ext)) {
    if (/review|검수/.test(p)) return "review";
    if (/quote|견적/.test(p)) return "quote";
    if (/schema/.test(p)) return "schema";
    if (/api/.test(p)) return "api";
    if (/spec|\bac\b|ac\.md/.test(p)) return "spec";
    if (/design|화면|시안/.test(p)) return "design";
    if (/status|진행/.test(p)) return "status";
    if (/plan|기획/.test(p)) return "plan";
  }
  if (language && /^(tsx?|jsx?|html|css|sql|py|go|java|json|sh)$/i.test(language)) {
    return language === "sql" ? "schema" : language === "html" || language === "css" ? "design" : "code";
  }
  return "ref";
}

function slugTitle(path: string, fallback: string): string {
  const base = path.split("/").filter(Boolean).pop() ?? fallback;
  return base.replace(/\.[a-z0-9]+$/i, "") || fallback;
}

/**
 * 봇이 낸 산출물을 뽑는다.
 * 1) :::artifact kind="plan" title="..." path="..." 블록
 * 2) ```tsx title="app/x.tsx" (또는 // file: app/x.tsx 첫 줄) 코드펜스
 */
export function extractArtifacts(text: string): ExtractedArtifact[] {
  const found: ExtractedArtifact[] = [];
  const taken: string[] = [];

  const blockRe = /:::artifact([^\n]*)\n([\s\S]*?)\n:::/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(text)) !== null) {
    const attrs = parseAttrs(m[1] ?? "");
    const body = m[2].trim();
    if (!body) continue;
    const path = (attrs.path ?? attrs.title ?? "artifact.md").trim();
    found.push({
      kind: detectKind(path, attrs.lang, attrs.kind),
      title: attrs.title ?? slugTitle(path, "산출물"),
      path,
      body,
      language: attrs.lang,
    });
    taken.push(m[0]);
  }

  const fenceRe = /```([\w+-]+)?[ \t]*([^\n]*)\n([\s\S]*?)```/g;
  while ((m = fenceRe.exec(text)) !== null) {
    if (taken.some((t) => t.includes(m![0]))) continue;
    const language = (m[1] ?? "").toLowerCase();
    const info = m[2] ?? "";
    const code = m[3] ?? "";
    const attrs = parseAttrs(info);
    const inlinePath = info.match(/([A-Za-z0-9_./-]+\.(?:tsx|ts|jsx|js|css|html|sql|md|json|py))/);
    const firstLine = code.split("\n")[0]?.trim() ?? "";
    const commentPath = firstLine.match(/(?:\/\/|#|<!--)\s*(?:file|path)\s*[:：]\s*([^\s>]+)/i);
    const path = attrs.path ?? attrs.title ?? commentPath?.[1] ?? inlinePath?.[1];
    if (!path) continue;
    const body = commentPath ? code.split("\n").slice(1).join("\n").trim() : code.trim();
    if (!body) continue;
    found.push({
      kind: detectKind(path, language, attrs.kind),
      title: attrs.title && !attrs.title.includes(".") ? attrs.title : slugTitle(path, "코드"),
      path,
      body,
      language: language || attrs.lang,
    });
  }

  return found;
}

/** 타자로 흘러가는 중에도 :::artifact 원문이 보이지 않게 가린다 */
export function visibleStreamText(text: string): string {
  const replaced = text.replace(/:::artifact[^\n]*\n[\s\S]*?\n:::/g, "\n▤ 산출물 카드로 저장 중…\n");
  const open = replaced.indexOf(":::artifact");
  const cut = open >= 0 ? `${replaced.slice(0, open)}\n▤ 산출물 작성 중…` : replaced;
  return cut.replace(/\n{3,}/g, "\n\n").trim();
}

/** 채팅 말풍선에서는 :::artifact 블록을 걷어내고 카드로 따로 보여준다. */
export function stripArtifactBlocks(text: string): string {
  return text
    .replace(/:::artifact[^\n]*\n[\s\S]*?\n:::/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** 줄 단위 diff 개수 — 미리보기/변경 로그의 +n −n 표시용 */
export function diffCounts(oldText: string, newText: string): { additions: number; deletions: number } {
  const a = oldText ? oldText.split("\n") : [];
  const b = newText ? newText.split("\n") : [];
  if (!a.length) return { additions: b.length, deletions: 0 };
  if (a.length * b.length > 400_000) {
    return { additions: Math.max(0, b.length - a.length), deletions: Math.max(0, a.length - b.length) };
  }
  // LCS 길이
  const prev = new Array(b.length + 1).fill(0);
  const cur = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = cur[j];
  }
  const lcs = prev[b.length];
  return { additions: b.length - lcs, deletions: a.length - lcs };
}

export function nextVersion(existing: { path: string; version: number }[], path: string): number {
  const versions = existing.filter((a) => a.path === path).map((a) => a.version);
  return versions.length ? Math.max(...versions) + 1 : 1;
}
