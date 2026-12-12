"use client";

import React, { useRef, useState } from "react";
import type { AppState, RoleId } from "@/lib/types";
import type { MuriEngine } from "@/lib/engine";
import { providerBadge, providerPreset } from "@/lib/providers";
import { parseImportedState, serializeState } from "@/lib/storage";
import { budgetPercent } from "@/lib/orchestrator";
import { Avatar, Badge, Button, Dot, Modal } from "./ui";

function stateLabel(state: string): string {
  switch (state) {
    case "running":
      return "자동 진행 중";
    case "paused":
      return "일시정지";
    case "awaiting_manual":
      return "수동 입력 대기";
    case "done":
      return "완료";
    case "stopped":
      return "종료";
    default:
      return "대기";
  }
}

export function Sidebar({
  engine,
  state,
  onOpenBot,
  onClose,
  onManageRoles,
}: {
  engine: MuriEngine;
  state: AppState;
  onOpenBot: (role: RoleId) => void;
  onClose?: () => void;
  onManageRoles?: () => void;
}) {
  const [roomModal, setRoomModal] = useState(false);
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const room = engine.room;
  const used = budgetPercent(room);
  const connected = state.bots.filter((b) => b.provider !== "demo" && b.provider !== "manual_bridge").length;
  const live = state.bots.filter((b) => !b.muted).length;

  function exportJson() {
    const blob = new Blob([serializeState(state)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `muri-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice("내보냈습니다 — 키가 포함되니 공유하지 마세요.");
  }

  async function importJson(file: File) {
    const text = await file.text();
    const result = parseImportedState(text);
    if (!result.ok) {
      setNotice(`가져오기 실패: ${result.error}`);
      return;
    }
    engine.replaceState(result.state);
    setNotice("가져왔습니다.");
  }

  return (
    <aside className="flex h-full w-full flex-col border-r border-line bg-[#FBF6EC]">
      <div className="flex items-center gap-2 px-3.5 pb-2 pt-3.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-coral text-[19px] font-bold text-[#FFFCF7]">
          무
        </span>
        <div className="min-w-0 flex-1">
          <div className="jua flex items-center gap-1 text-[17px] leading-none">
            무리 <span className="rounded bg-[#F1E9DC] px-1 text-[10px] font-normal text-ink-2">v2</span>
          </div>
          <div className="mt-0.5 text-[10.5px] text-ink-3">MURI · {state.bots.length}역할 협업방</div>
        </div>
        {onClose ? (
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-ink-3 lg:hidden" aria-label="닫기">
            ×
          </button>
        ) : null}
      </div>

      <div className="px-3.5">
        <Button variant="dark" className="w-full" onClick={() => setRoomModal(true)} data-testid="new-room">
          + 새 방 만들기
        </Button>
      </div>

      <div className="mt-4 flex items-center justify-between px-3.5">
        <span className="text-[11.5px] font-bold text-ink-2">방</span>
        <span className="text-[11px] text-ink-3">{state.rooms.length}</span>
      </div>
      <div className="thin-scroll mt-1 max-h-[26vh] overflow-y-auto px-2 pb-1">
        {state.rooms.map((r) => {
          const active = r.id === state.activeRoomId;
          return (
            <button
              key={r.id}
              onClick={() => {
                engine.setActiveRoom(r.id);
                onClose?.();
              }}
              className={`mb-1 flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left ${
                active ? "bg-[#F1E7D8] ring-1 ring-[#E3D6C3]" : "hover:bg-[#F5EDE0]"
              }`}
            >
              <Dot tone={r.state === "running" ? "coral" : r.state === "done" ? "green" : r.state === "paused" ? "amber" : "gray"} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-semibold text-ink">{r.title}</span>
                <span className="block truncate text-[10.5px] text-ink-3">
                  {stateLabel(r.state)} · {r.turn}/{r.rules.maxTurns}턴
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-line px-3.5 pt-2.5">
        <span className="flex items-center gap-1 text-[11.5px] font-bold text-ink-2">
          역할 {state.bots.length}
          {onManageRoles ? (
            <button
              onClick={onManageRoles}
              data-testid="open-role-manager-sidebar"
              className="rounded-md border border-line bg-panel px-1.5 py-[1px] text-[10.5px] font-semibold text-ink-2 hover:border-coral hover:text-coral"
            >
              관리
            </button>
          ) : null}
        </span>
        <span className="text-[10.5px] text-ink-3" title="실제 모델(키)로 연결된 봇 수">
          가동 {live}/{state.bots.length} · 실모델 {connected}
        </span>
      </div>
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {state.bots.map((b) => {
          const preset = providerPreset(b.provider);
          const badge = providerBadge(b.provider);
          return (
            <button
              key={b.id}
              data-testid={`bot-row-${b.role}`}
              onClick={() => {
                onOpenBot(b.role);
                onClose?.();
              }}
              className="mb-0.5 flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-[#F5EDE0]"
            >
              <Avatar label={b.emoji} color={b.color} size={30} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1">
                  <span className="truncate text-[12.5px] font-semibold text-ink">{b.name}</span>
                  {b.muted ? <Badge tone="gray">음소거</Badge> : null}
                </span>
                <span className="block truncate text-[10.5px] text-ink-3">
                  {b.label} · {preset.short}
                  {b.provider !== "demo" && b.provider !== "manual_bridge" ? ` ${b.model}` : ""}
                </span>
              </span>
              <Badge tone={badge.tone}>{badge.text}</Badge>
            </button>
          );
        })}
      </div>

      <div className="border-t border-line px-3.5 py-2.5">
        <div className="flex items-center justify-between text-[10.5px] text-ink-3">
          <span>이번 방 사용량 {used}%</span>
          <span>
            ${room.costUsd.toFixed(2)} / ${room.rules.maxCostUsd}
          </span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#EFE6D6]">
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.max(2, used)}%`, background: used >= 80 ? "#C4392A" : "#E2643F" }}
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <Button size="sm" variant="ghost" onClick={exportJson}>
            내보내기
          </Button>
          <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
            가져오기
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importJson(f);
              e.target.value = "";
            }}
          />
        </div>
        {notice ? <p className="mt-1 text-[10.5px] text-coral">{notice}</p> : null}
        <p className="mt-1.5 text-[10px] leading-snug text-ink-3">
          피클·뮤즈는 공개 API가 없어 대체 모델 또는 <b className="text-ink-2">수동 브릿지</b>로만 붙습니다.
        </p>
      </div>

      <Modal
        open={roomModal}
        onClose={() => setRoomModal(false)}
        title="새 방 만들기"
        subtitle="방마다 지금 역할 구성이 그대로 쓰입니다."
        footer={
          <div className="flex justify-end gap-1.5">
            <Button variant="ghost" onClick={() => setRoomModal(false)}>
              취소
            </Button>
            <Button
              variant="primary"
              data-testid="create-room-submit"
              onClick={() => {
                engine.createRoom(title.trim() || "새 방", goal.trim());
                setTitle("");
                setGoal("");
                setRoomModal(false);
                onClose?.();
              }}
            >
              만들기
            </Button>
          </div>
        }
      >
        <label className="block text-[11.5px] font-semibold text-ink-2" htmlFor="room-title">
          방 이름
        </label>
        <input
          id="room-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="리뷰 리뉴얼 · 1차 구현"
          className="mt-1 w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-[16px] outline-none focus:border-coral sm:text-[13.5px]"
        />
        <label className="mt-3 block text-[11.5px] font-semibold text-ink-2" htmlFor="room-goal">
          목표 (한 줄)
        </label>
        <input
          id="room-goal"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="리뷰 요약 + 구매 흐름 정리"
          className="mt-1 w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-[16px] outline-none focus:border-coral sm:text-[13.5px]"
        />
      </Modal>
    </aside>
  );
}
