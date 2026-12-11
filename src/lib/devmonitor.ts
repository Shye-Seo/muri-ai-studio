import type { Artifact, FileEvent, RoleId } from "./types";
import { roleDef } from "./roles";

export function isPreviewable(a: Artifact): boolean {
  if (a.language === "html" || a.path.endsWith(".html")) return true;
  return /<!doctype html|<html/i.test(a.body.slice(0, 400));
}

/** 마지막 성공 빌드 화면에 해당하는 산출물(가장 최근 html) */
export function latestPreview(artifacts: Artifact[]): Artifact | null {
  const html = artifacts.filter(isPreviewable);
  if (!html.length) return null;
  return [...html].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
}

export function buildPreviewDocument(artifact: Artifact): string {
  const body = artifact.body;
  if (/<html[\s>]/i.test(body)) return body;
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  :root { --bg:#F6F1E8; --panel:#FFFCF7; --line:#E7DFD2; --ink:#241F1A; --ink2:#5A5046; --coral:#E2643F; }
  * { box-sizing:border-box; }
  body { margin:0; padding:20px; background:var(--bg); color:var(--ink);
         font-family: Pretendard, -apple-system, "Apple SD Gothic Neo", system-ui, sans-serif; font-size:15px; line-height:1.55; }
  .card { background:var(--panel); border:1px solid var(--line); border-radius:14px; padding:14px; margin-bottom:10px; }
  h1,h2,h3 { margin:0 0 8px; font-size:17px; }
  .muted { color:var(--ink2); font-size:13px; }
  .pill { display:inline-block; background:#FBE6DE; color:var(--coral); border-radius:999px; padding:2px 10px; font-size:12px; }
</style></head>
<body>${body}</body></html>`;
}

export interface WorkInProgress {
  role: RoleId;
  botName: string;
  path: string;
  progress: number;
  startedAt: string;
  nextRole?: RoleId | null;
}

export function summarizeChanges(events: FileEvent[]): { path: string; additions: number; deletions: number; op: string; role?: RoleId; at: string }[] {
  return events.map((e) => ({
    path: e.path,
    additions: e.additions,
    deletions: e.deletions,
    op: e.op,
    role: e.role,
    at: e.createdAt,
  }));
}

export function roleTag(role?: RoleId): string {
  return role ? roleDef(role).short : "—";
}
