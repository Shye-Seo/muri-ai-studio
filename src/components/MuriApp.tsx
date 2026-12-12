"use client";

import React, { useEffect, useState } from "react";
import { MuriEngine } from "@/lib/engine";
import { loadState } from "@/lib/storage";
import { MAX_ROLES } from "@/lib/roles";
import type { RoleId } from "@/lib/types";
import { Sidebar } from "./Sidebar";
import { ChatStream } from "./ChatStream";
import { Composer } from "./Composer";
import { RightPanel, LiveView, VaultView, type RightTab } from "./RightPanel";
import { ArtifactDetail } from "./ArtifactDetail";
import { BotSettings } from "./BotSettings";
import { RoleManager } from "./RoleManager";
import { Badge, Button, Dot } from "./ui";

function stageOf(state: string): { label: string; tone: "green" | "amber" | "gray" | "coral" | "blue" } {
  switch (state) {
    case "running":
      return { label: "자동 진행 중", tone: "green" };
    case "paused":
      return { label: "일시정지", tone: "amber" };
    case "awaiting_manual":
      return { label: "수동 입력 대기", tone: "amber" };
    case "done":
      return { label: "완료", tone: "blue" };
    default:
      return { label: "대기", tone: "gray" };
  }
}

export function MuriApp() {
  const [engine, setEngine] = useState<MuriEngine | null>(null);
  const [, force] = useState(0);
  const [mobileTab, setMobileTab] = useState<"chat" | "live" | "vault">("chat");
  const [rightTab, setRightTab] = useState<RightTab>("live");
  const [artifactOpen, setArtifactOpen] = useState<string | null>(null);
  const [settingsRole, setSettingsRole] = useState<RoleId | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [roleManagerOpen, setRoleManagerOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    const e = new MuriEngine(loadState());
    setEngine(e);
    return () => {
      void e.stop();
    };
  }, []);

  useEffect(() => {
    if (!engine) return;
    const unsub = engine.subscribe(() => force((n) => n + 1));
    return unsub;
  }, [engine]);

  if (!engine) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-bg">
        <div className="flex items-center gap-2 text-ink-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-coral text-[18px] font-bold text-white">무</span>
          불러오는 중…
        </div>
      </div>
    );
  }

  const state = engine.state;
  const room = engine.room;
  const stage = stageOf(room.state);
  const busy = room.state === "running" || room.state === "awaiting_manual";
  const openArtifact = artifactOpen ? room.artifacts.find((a) => a.id === artifactOpen) ?? null : null;

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-bg">
      <div className="hidden w-[236px] flex-none lg:block">
        <Sidebar
          engine={engine}
          state={state}
          onOpenBot={(role) => {
            setSettingsRole(role);
            setSettingsOpen(true);
          }}
          onManageRoles={() => setRoleManagerOpen(true)}
        />
      </div>

      {drawer ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div className="h-full w-[86%] max-w-[320px] bg-[#FBF6EC] shadow-pop">
            <Sidebar
              engine={engine}
              state={state}
              onOpenBot={(role) => {
                setSettingsRole(role);
                setSettingsOpen(true);
              }}
              onManageRoles={() => {
                setDrawer(false);
                setRoleManagerOpen(true);
              }}
              onClose={() => setDrawer(false)}
            />
          </div>
          <button className="h-full flex-1 bg-[#241f1a]/35" aria-label="메뉴 닫기" onClick={() => setDrawer(false)} />
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-line bg-panel/85 px-2.5 py-2 backdrop-blur lg:px-4">
          <button
            onClick={() => setDrawer(true)}
            className="rounded-lg border border-line px-2 py-1 text-[13px] text-ink-2 lg:hidden"
            aria-label="방 목록 열기"
            data-testid="open-drawer"
          >
            ☰
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h1 className="jua truncate text-[15px] leading-tight text-ink lg:text-[18px]">{room.title}</h1>
              <Badge tone={stage.tone}>
                <Dot tone={stage.tone === "green" ? "green" : stage.tone === "amber" ? "amber" : stage.tone === "blue" ? "blue" : "gray"} />
                {stage.label}
              </Badge>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-ink-3">
              <span className="hidden sm:inline">{state.bots.length}역할</span>
              <span className="hidden sm:inline">·</span>
              <span>
                {room.turn}/{room.rules.maxTurns}턴
              </span>
              <span>·</span>
              <span>${room.costUsd.toFixed(2)}</span>
              <span>·</span>
              <span className="hidden sm:inline">자료 {room.artifacts.length} · 검수 통과 {room.artifacts.filter((a) => a.reviewState === "pass").length}</span>
              <span className="sm:hidden">자료 {room.artifacts.length}</span>
            </div>
          </div>

          <div className="hidden items-center gap-1 md:flex">
            {state.bots.map((b) => (
              <button
                key={b.id}
                onClick={() => {
                  setSettingsRole(b.role);
                  setSettingsOpen(true);
                }}
                title={`${b.label} · ${b.name}`}
                data-testid={`head-role-${b.role}`}
                className="flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white"
                style={{ background: b.provider === "demo" ? `${b.color}AA` : b.color }}
              >
                {b.emoji}
              </button>
            ))}
            <button
              onClick={() => setRoleManagerOpen(true)}
              data-testid="open-role-manager-head"
              title="역할 관리 (추가·수정·삭제)"
              className="flex h-6 items-center rounded-md border border-line px-1.5 text-[10px] font-bold text-ink-2 hover:border-coral hover:text-coral"
            >
              {state.bots.length}/{MAX_ROLES} +
            </button>
          </div>

          <Button
            data-testid="stop-header"
            size="sm"
            variant={busy ? "danger" : "outline"}
            onClick={() => void engine.stop()}
            disabled={!busy}
            className="!rounded-lg"
          >
            <span className="inline-block h-2 w-2 rounded-sm bg-current" aria-hidden /> 중단
          </Button>
          <button
            onClick={() => {
              setSettingsRole(engine.state.bots[0]?.role ?? "plan");
              setSettingsOpen(true);
            }}
            className="rounded-lg border border-line px-2 py-1 text-[13px] text-ink-2"
            aria-label="AI 연결 설정"
            data-testid="open-settings"
          >
            ⋯
          </button>
        </header>

        <div className="flex border-b border-line bg-[#FBF6EC] lg:hidden">
          {[
            { id: "chat" as const, label: "채팅" },
            { id: "live" as const, label: "실시간 개발" },
            { id: "vault" as const, label: `자료함 ${room.artifacts.length}` },
          ].map((t) => (
            <button
              key={t.id}
              data-testid={`seg-${t.id}`}
              onClick={() => setMobileTab(t.id)}
              className={`relative flex-1 px-2 py-2.5 text-[12.5px] font-semibold ${
                mobileTab === t.id ? "text-ink" : "text-ink-3"
              }`}
            >
              {t.label}
              {mobileTab === t.id ? <span className="absolute inset-x-3 -bottom-px h-[2px] rounded bg-coral" /> : null}
            </button>
          ))}
        </div>

        <main className="flex min-h-0 flex-1">
          <section className={`min-w-0 flex-1 flex-col ${mobileTab === "chat" ? "flex" : "hidden"} lg:flex`}>
            <ChatStream room={room} engine={engine} onOpenArtifact={setArtifactOpen} />
            <Composer engine={engine} room={room} />
          </section>

          {mobileTab !== "chat" ? (
            <section className="flex min-h-0 flex-1 flex-col lg:hidden">
              {mobileTab === "live" ? <LiveView room={room} onOpenArtifact={setArtifactOpen} /> : null}
              {mobileTab === "vault" ? <VaultView room={room} onOpenArtifact={setArtifactOpen} /> : null}
            </section>
          ) : null}

          <aside className="hidden w-[360px] flex-none border-l border-line lg:block">
            <RightPanel room={room} tab={rightTab} onTab={setRightTab} onOpenArtifact={setArtifactOpen} />
          </aside>
        </main>
      </div>

      <ArtifactDetail artifact={openArtifact} room={room} onClose={() => setArtifactOpen(null)} />
      {settingsOpen ? (
        <BotSettings
          engine={engine}
          role={settingsRole}
          onClose={() => {
            setSettingsOpen(false);
            setSettingsRole(null);
          }}
          onManageRoles={() => {
            setSettingsOpen(false);
            setSettingsRole(null);
            setRoleManagerOpen(true);
          }}
        />
      ) : null}
      {roleManagerOpen ? <RoleManager engine={engine} onClose={() => setRoleManagerOpen(false)} /> : null}
    </div>
  );
}
