"use client";

import React, { useMemo, useState } from "react";
import type { Artifact, Room } from "@/lib/types";
import { roleDef } from "@/lib/roles";
import { buildPreviewDocument, latestPreview } from "@/lib/devmonitor";
import { reviewBadge, kindLabel } from "./ArtifactDetail";
import { Badge, hhmm, timeAgo } from "./ui";

export type RightTab = "live" | "vault" | "board";

const FILTERS: { id: string; label: string; kinds: string[] }[] = [
  { id: "all", label: "전체", kinds: [] },
  { id: "plan", label: "기획", kinds: ["plan", "spec", "status"] },
  { id: "design", label: "화면", kinds: ["design"] },
  { id: "build", label: "설계", kinds: ["api", "schema", "code"] },
  { id: "review", label: "검수", kinds: ["review"] },
  { id: "quote", label: "견적", kinds: ["quote"] },
];

/* ------------------------------ 실시간 개발 ------------------------------ */

function LiveDev({ room, onOpenArtifact }: { room: Room; onOpenArtifact: (id: string) => void }) {
  const [viewport, setViewport] = useState<393 | 768 | 1280>(393);
  const [nonce, setNonce] = useState(0);
  const streaming = [...room.messages].reverse().find((m) => m.state === "streaming");
  const lastEvent = [...room.fileEvents].reverse()[0];
  const preview = latestPreview(room.artifacts);
  const lastArtifact = [...room.artifacts].reverse()[0];
  const inWork = streaming?.role ?? lastEvent?.role ?? room.lastSpeaker;
  const workRole = inWork ? roleDef(inWork) : null;
  const latestPaths = new Map<string, (typeof room.artifacts)[number]>();
  room.artifacts.forEach((a) => latestPaths.set(a.path, a));
  const reviewing = [...latestPaths.values()].filter((a) => ["conditional", "fail", "pending"].includes(a.reviewState));
  const codeCount = room.artifacts.filter((a) => a.kind === "code" || a.kind === "schema").length;
  const passed = room.artifacts.filter((a) => a.reviewState === "pass").length;

  return (
    <div className="thin-scroll space-y-3 overflow-y-auto px-3 py-3">
      <section>
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-[12px] font-bold text-ink">지금 작업 중</h3>
          <span className="text-[10.5px] text-ink-3">{streaming ? "1초 갱신" : "대기"}</span>
        </div>
        {workRole ? (
          <div className="rounded-xl border border-line bg-panel px-3 py-2.5">
            <div className="flex items-center gap-1.5">
              <span
                className="flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-bold text-white"
                style={{ background: workRole.color }}
              >
                {workRole.emoji}
              </span>
              <span className="text-[12px] font-semibold text-ink">{workRole.defaultName}</span>
              <span className="truncate text-[11px] text-ink-3">
                {streaming ? "작성 중" : lastEvent ? lastEvent.path : room.goal || "—"}
              </span>
              <span className="ml-auto text-[10.5px] text-ink-3">
                {streaming ? hhmm(streaming.createdAt) : lastArtifact ? timeAgo(lastArtifact.createdAt) : ""}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#EFE6D6]">
              <div
                className="h-full rounded-full bg-coral transition-all"
                style={{ width: streaming ? "62%" : workRole ? "100%" : "4%" }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[10.5px] text-ink-3">
              <span>{streaming ? "편집 진행 62%" : "마지막 작업 완료"}</span>
              <span>다음: {room.nextHint ? roleDef(room.nextHint).defaultName : "—"}</span>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-line-strong px-3 py-3 text-center text-[11.5px] text-ink-3">
            아직 작업이 없습니다. 목표를 보내면 여기에서 파일이 움직입니다.
          </div>
        )}
      </section>

      <section>
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-[12px] font-bold text-ink">파일 변경 로그</h3>
          <span className="text-[10.5px] text-ink-3">diff 보기</span>
        </div>
        <div className="space-y-1">
          {room.fileEvents.length === 0 ? (
            <p className="text-[11px] text-ink-3">
              봇이 도구를 안 쓰고 코드를 채팅에만 붙이면 로그가 비어 보입니다(도구 미사용).
            </p>
          ) : (
            [...room.fileEvents]
              .reverse()
              .slice(0, 12)
              .map((e) => {
                const art = [...room.artifacts].reverse().find((a) => a.path === e.path);
                return (
                  <button
                    key={e.id}
                    onClick={() => art && onOpenArtifact(art.id)}
                    className="flex w-full items-center gap-1.5 rounded-lg border border-transparent px-1.5 py-1 text-left hover:border-line hover:bg-panel"
                  >
                    <span className={`text-[11px] ${e.op === "create" ? "text-teal" : "text-amber"}`}>
                      {e.op === "create" ? "+" : "↻"}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11.5px] font-medium text-ink">{e.path}</span>
                      <span className="block text-[10px] text-ink-3">
                        {e.role ? roleDef(e.role).defaultName : "—"} · {hhmm(e.createdAt)}
                      </span>
                    </span>
                    <span className="flex-none text-[10.5px]">
                      <span className="text-teal">+{e.additions}</span> <span className="text-red">−{e.deletions}</span>
                    </span>
                  </button>
                );
              })
          )}
        </div>
      </section>

      <section>
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-[12px] font-bold text-ink">실행·빌드</h3>
          <span className="text-[10.5px] text-ink-3">미리보기 기준</span>
        </div>
        <div className="space-y-1.5 rounded-xl border border-line bg-panel px-3 py-2.5 text-[11.5px]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-ink">
              <span className={preview ? "text-teal" : "text-ink-3"}>●</span> 미리보기 {preview ? "준비됨" : "없음"}
            </span>
            <span className="text-ink-3">{preview ? timeAgo(preview.createdAt) : "—"}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-ink">
              <span className="text-teal">●</span> 코드 산출물 {codeCount}개 · 1차 검수 통과 {passed}건
            </span>
            <span className="text-ink-3">{reviewing.length ? `${reviewing.length} 대기` : "정상"}</span>
          </div>
          <p className="text-[10.5px] leading-snug text-ink-3">
            이 앱은 실제 빌드·테스트를 돌리지 않습니다(비용·시간 발생). 미리보기는 HTML 산출물로만 만듭니다.
          </p>
        </div>
      </section>

      <section>
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-[12px] font-bold text-ink">미리보기</h3>
          {preview ? (
            <button onClick={() => onOpenArtifact(preview.id)} className="text-[10.5px] font-semibold text-coral">
              열기 →
            </button>
          ) : null}
        </div>
        {preview ? (
          <div className="rounded-xl border border-line bg-panel p-2">
            <div className="mb-1.5 flex items-center justify-between gap-1">
              <span className="truncate text-[11px] text-ink-2">{preview.path}</span>
              <div className="flex gap-0.5">
                {([393, 768, 1280] as const).map((w) => (
                  <button
                    key={w}
                    onClick={() => setViewport(w)}
                    className={`rounded-md px-1.5 py-[2px] text-[10px] font-semibold ${
                      viewport === w ? "bg-ink text-white" : "bg-[#F1E9DC] text-ink-2"
                    }`}
                  >
                    {w}
                  </button>
                ))}
                <button onClick={() => setNonce((n) => n + 1)} className="rounded-md bg-[#F1E9DC] px-1.5 py-[2px] text-[10px]" title="다시 그리기">
                  ↻
                </button>
              </div>
            </div>
            <div className="thin-scroll overflow-x-auto">
              <iframe
                key={`${preview.id}-${viewport}-${nonce}`}
                title="실시간 미리보기"
                sandbox="allow-scripts"
                srcDoc={buildPreviewDocument(preview)}
                style={{ width: viewport, maxWidth: "100%", height: 240 }}
                className="rounded-lg border border-line bg-white"
              />
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-line-strong px-3 py-2 text-[11px] text-ink-3">
            화면담당이 HTML 미리보기를 내면 여기에 뜹니다.
          </p>
        )}
      </section>

      <section>
        <h3 className="mb-1 text-[12px] font-bold text-ink">1차 검수 큐</h3>
        {reviewing.length === 0 ? (
          <p className="text-[11px] text-ink-3">대기 없음 · 통과 {passed}건</p>
        ) : (
          <div className="space-y-1">
            {reviewing.map((a, i) => (
              <button
                key={a.id}
                onClick={() => onOpenArtifact(a.id)}
                className="flex w-full items-center gap-1.5 rounded-lg border border-line bg-panel px-2 py-1.5 text-left"
              >
                <span className="text-[10px] font-bold text-ink-3">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink">{a.title} v{a.version}</span>
                {reviewBadge(a.reviewState)}
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* -------------------------------- 자료함 -------------------------------- */

function Vault({ room, onOpenArtifact }: { room: Room; onOpenArtifact: (id: string) => void }) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const items = useMemo(() => {
    const kinds = FILTERS.find((f) => f.id === filter)?.kinds ?? [];
    return [...room.artifacts]
      .reverse()
      .filter((a) => (kinds.length ? kinds.includes(a.kind) : true))
      .filter((a) => (query ? (a.title + a.body + a.path).toLowerCase().includes(query.toLowerCase()) : true));
  }, [room.artifacts, filter, query]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-3 pt-2.5">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="제목·본문 검색"
          className="w-full rounded-xl border border-line-strong bg-white px-2.5 py-1.5 text-[16px] outline-none focus:border-coral sm:text-[12px]"
        />
        <div className="no-scrollbar mt-1.5 flex gap-1 overflow-x-auto pb-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`flex-none rounded-full px-2 py-[3px] text-[11px] font-semibold ${
                filter === f.id ? "bg-ink text-white" : "bg-[#F1E9DC] text-ink-2"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <div className="thin-scroll mt-1 min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line-strong px-3 py-3 text-center text-[11.5px] text-ink-3">
            아직 저장된 산출물이 없습니다.
          </p>
        ) : (
          <div className="space-y-1">
            {items.map((a) => (
              <button
                key={a.id}
                data-testid="vault-item"
                onClick={() => onOpenArtifact(a.id)}
                className="flex w-full items-center gap-2 rounded-xl border border-line bg-panel px-2.5 py-2 text-left hover:border-line-strong"
              >
                <span className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-[#F1E9DC] text-[12px]">
                  {a.kind === "code" ? "⌘" : a.kind === "design" ? "◲" : a.kind === "quote" ? "₩" : a.kind === "review" ? "✓" : "▤"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold text-ink">{a.title}</span>
                  <span className="block truncate text-[10px] text-ink-3">
                    v{a.version} · {a.role ? roleDef(a.role).defaultName : "—"} · {kindLabel(a.kind)}
                  </span>
                </span>
                <span className="flex-none">
                  {a.kind === "review" ? <Badge tone="blue">검수 기록</Badge> : reviewBadge(a.reviewState)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="border-t border-line px-3 py-2 text-[10.5px] text-ink-3">
        같은 경로는 덮어쓰지 않고 v1…vN 으로 쌓입니다. 다운로드는 카드를 열어 받습니다.
      </div>
    </div>
  );
}

/* -------------------------------- 작업 보드 ------------------------------- */

const STATUS: { id: "todo" | "doing" | "done" | "blocked"; label: string; tone: string }[] = [
  { id: "doing", label: "진행 중", tone: "text-coral" },
  { id: "todo", label: "할 일", tone: "text-ink-2" },
  { id: "blocked", label: "막힘", tone: "text-amber" },
  { id: "done", label: "완료", tone: "text-teal" },
];

function Board({ room }: { room: Room }) {
  return (
    <div className="thin-scroll space-y-3 overflow-y-auto px-3 py-3">
      {room.tasks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-3 py-3 text-center text-[11.5px] text-ink-3">
          봇이 턴 결과에 작업을 넣으면 여기로 모입니다.
        </p>
      ) : null}
      {STATUS.map((s) => {
        const items = room.tasks.filter((t) => t.status === s.id);
        if (!items.length) return null;
        return (
          <section key={s.id}>
            <h3 className={`mb-1 text-[11.5px] font-bold ${s.tone}`}>
              {s.label} {items.length}
            </h3>
            <div className="space-y-1">
              {items.map((t) => (
                <div key={t.id} className="rounded-xl border border-line bg-panel px-2.5 py-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 flex-none rounded-full"
                      style={{ background: t.role ? roleDef(t.role).color : "#A79B8B" }}
                    />
                    <span className="min-w-0 flex-1 text-[12px] text-ink">{t.title}</span>
                    <span className="text-[10px] text-ink-3">{t.role ? roleDef(t.role).defaultName : "—"}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      <section className="pt-1">
        <h3 className="mb-1 text-[11.5px] font-bold text-ink">중재 타임라인</h3>
        <ol className="space-y-1">
          {room.messages
            .filter((m) => m.kind === "steer" || (m.kind === "system" && m.body.includes("중단")))
            .slice(-8)
            .map((m) => (
              <li key={m.id} className="flex gap-1.5 text-[11px] text-ink-2">
                <span className="text-ink-3">{hhmm(m.createdAt)}</span>
                <span className="min-w-0 flex-1 truncate">{m.body.split("\n")[0]}</span>
              </li>
            ))}
          {room.messages.filter((m) => m.kind === "steer").length === 0 ? (
            <li className="text-[11px] text-ink-3">아직 사람 개입이 없습니다.</li>
          ) : null}
        </ol>
      </section>
    </div>
  );
}

/* -------------------------------- 패널 -------------------------------- */

export function RightPanel({
  room,
  tab,
  onTab,
  onOpenArtifact,
}: {
  room: Room;
  tab: RightTab;
  onTab: (t: RightTab) => void;
  onOpenArtifact: (id: string) => void;
}) {
  const tabs: { id: RightTab; label: string; count?: number }[] = [
    { id: "live", label: "실시간 개발" },
    { id: "vault", label: "자료함", count: room.artifacts.length },
    { id: "board", label: "작업 보드" },
  ];
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#FBF6EC]">
      <div className="flex gap-1 border-b border-line px-2 pt-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            data-testid={`tab-${t.id}`}
            onClick={() => onTab(t.id)}
            className={`flex-1 rounded-t-lg px-2 py-2 text-[11.5px] font-semibold ${
              tab === t.id ? "bg-panel text-ink shadow-[0_-1px_0_#E7DFD2]" : "text-ink-3"
            }`}
          >
            {t.label}
            {typeof t.count === "number" ? (
              <span className="ml-1 rounded bg-[#F1E9DC] px-1 text-[10px] text-ink-2">{t.count}</span>
            ) : null}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {tab === "live" ? <LiveDev room={room} onOpenArtifact={onOpenArtifact} /> : null}
        {tab === "vault" ? <Vault room={room} onOpenArtifact={onOpenArtifact} /> : null}
        {tab === "board" ? <Board room={room} /> : null}
      </div>
    </div>
  );
}

export function VaultView({ room, onOpenArtifact }: { room: Room; onOpenArtifact: (id: string) => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#FBF6EC]">
      <Vault room={room} onOpenArtifact={onOpenArtifact} />
    </div>
  );
}

export function LiveView({ room, onOpenArtifact }: { room: Room; onOpenArtifact: (id: string) => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-[#FBF6EC]">
      <LiveDev room={room} onOpenArtifact={onOpenArtifact} />
    </div>
  );
}

export type { Artifact };
