"use client";

import React, { useMemo, useState } from "react";
import type { BotConfig, RoleId } from "@/lib/types";
import type { MuriEngine } from "@/lib/engine";
import { MAX_ROLES, MIN_ROLES, ROLE_PALETTE } from "@/lib/roles";
import { Avatar, Badge, Button, Modal } from "./ui";

/** 색을 고르면 배경(soft)도 같이 계산한다 */
function softOf(color: string): string {
  const hex = color.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const mix = (v: number) => Math.round(v + (255 - v) * 0.86);
  return `#${[mix(r), mix(g), mix(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const SWATCHES = ["#E2643F", "#6A5AE0", "#0F9384", "#B47A0B", "#2F6C9E", ...ROLE_PALETTE.map((p) => p.color)];

function RoleRow({
  engine,
  bot,
  index,
  total,
  open,
  onToggle,
}: {
  engine: MuriEngine;
  bot: BotConfig;
  index: number;
  total: number;
  open: boolean;
  onToggle: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div
      data-testid={`role-row-${bot.role}`}
      className={`rounded-2xl border bg-panel ${open ? "border-coral/45 shadow-card" : "border-line"}`}
    >
      <div className="flex items-center gap-2 px-2.5 py-2">
        <div className="flex flex-none flex-col">
          <button
            aria-label="위로"
            data-testid={`role-up-${bot.role}`}
            onClick={() => engine.moveRole(bot.role, -1)}
            disabled={index === 0}
            className="rounded px-1 text-[11px] leading-3 text-ink-3 hover:text-ink disabled:opacity-25"
          >
            ▲
          </button>
          <button
            aria-label="아래로"
            data-testid={`role-down-${bot.role}`}
            onClick={() => engine.moveRole(bot.role, 1)}
            disabled={index === total - 1}
            className="rounded px-1 text-[11px] leading-3 text-ink-3 hover:text-ink disabled:opacity-25"
          >
            ▼
          </button>
        </div>

        <Avatar label={bot.emoji} color={bot.color} size={30} />
        <button onClick={onToggle} className="min-w-0 flex-1 text-left">
          <span className="flex flex-wrap items-center gap-1">
            <span className="truncate text-[13px] font-bold text-ink">{bot.label}</span>
            <span className="text-[11.5px] text-ink-3">{bot.name}</span>
            {bot.reviewer ? <Badge tone="amber">1차 검수</Badge> : null}
            {bot.builtin ? null : <Badge tone="gray">추가</Badge>}
          </span>
          <span className="mt-0.5 block truncate text-[11px] text-ink-3">
            {bot.summary || "설명 없음 — 눌러서 역할 설명을 적으세요"}
          </span>
        </button>
        <Button size="sm" variant={open ? "soft" : "outline"} onClick={onToggle} data-testid={`role-edit-${bot.role}`}>
          {open ? "접기" : "고치기"}
        </Button>
      </div>

      {open ? (
        <div className="border-t border-line px-3 py-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="text-[11.5px] font-semibold text-ink-2">직책명</span>
              <input
                data-testid={`role-label-${bot.role}`}
                value={bot.label}
                onChange={(e) => engine.updateRole(bot.role, { label: e.target.value })}
                placeholder="예: 데이터담당"
                className="mt-1 w-full rounded-xl border border-line-strong bg-white px-2.5 py-1.5 text-[16px] outline-none focus:border-coral sm:text-[13px]"
              />
            </label>
            <label className="block">
              <span className="text-[11.5px] font-semibold text-ink-2">짧은 이름 (칩에 표시)</span>
              <input
                data-testid={`role-short-${bot.role}`}
                value={bot.short}
                onChange={(e) => engine.updateRole(bot.role, { short: e.target.value })}
                placeholder="예: 데이터"
                className="mt-1 w-full rounded-xl border border-line-strong bg-white px-2.5 py-1.5 text-[16px] outline-none focus:border-coral sm:text-[13px]"
              />
            </label>
            <label className="block">
              <span className="text-[11.5px] font-semibold text-ink-2">봇 이름</span>
              <input
                data-testid={`role-name-${bot.role}`}
                value={bot.name}
                onChange={(e) => engine.updateRole(bot.role, { name: e.target.value })}
                placeholder="예: 다나"
                className="mt-1 w-full rounded-xl border border-line-strong bg-white px-2.5 py-1.5 text-[16px] outline-none focus:border-coral sm:text-[13px]"
              />
            </label>
            <label className="block">
              <span className="text-[11.5px] font-semibold text-ink-2">아이콘 글자 (1~2자)</span>
              <input
                data-testid={`role-emoji-${bot.role}`}
                value={bot.emoji}
                maxLength={2}
                onChange={(e) => engine.updateRole(bot.role, { emoji: e.target.value })}
                placeholder="예: 다"
                className="mt-1 w-full rounded-xl border border-line-strong bg-white px-2.5 py-1.5 text-[16px] outline-none focus:border-coral sm:text-[13px]"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-[11.5px] font-semibold text-ink-2">역할 설명 (이 봇이 맡는 일)</span>
              <input
                data-testid={`role-summary-${bot.role}`}
                value={bot.summary}
                onChange={(e) => engine.updateRole(bot.role, { summary: e.target.value })}
                placeholder="예: 지표 정의·집계 쿼리·대시보드 수치 검증"
                className="mt-1 w-full rounded-xl border border-line-strong bg-white px-2.5 py-1.5 text-[16px] outline-none focus:border-coral sm:text-[13px]"
              />
            </label>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11.5px] font-semibold text-ink-2">색</span>
            {SWATCHES.map((c) => (
              <button
                key={c}
                aria-label={`색 ${c}`}
                onClick={() => engine.updateRole(bot.role, { color: c, soft: softOf(c) })}
                className={`h-6 w-6 rounded-lg border-2 ${bot.color === c ? "border-ink" : "border-transparent"}`}
                style={{ background: c }}
              />
            ))}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5">
            <label className="flex items-center gap-1.5 text-[12px] text-ink-2">
              <input
                type="checkbox"
                data-testid={`role-reviewer-${bot.role}`}
                checked={bot.reviewer}
                onChange={() => engine.setReviewer(bot.role)}
                className="h-4 w-4 accent-[#E2643F]"
              />
              1차 검수 담당 (한 역할만)
            </label>
            <div className="flex gap-1.5">
              {confirmDelete ? (
                <>
                  <Button size="sm" variant="danger" onClick={() => engine.removeRole(bot.role)} data-testid={`role-delete-confirm-${bot.role}`}>
                    정말 뺄게요
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                    취소
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={total <= MIN_ROLES}
                  onClick={() => setConfirmDelete(true)}
                  data-testid={`role-delete-${bot.role}`}
                >
                  이 역할 빼기
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function RoleManager({ engine, onClose }: { engine: MuriEngine; onClose: () => void }) {
  const bots = engine.state.bots;
  const [openRole, setOpenRole] = useState<RoleId | null>(bots[0]?.role ?? null);
  const [confirmReset, setConfirmReset] = useState(false);
  const full = bots.length >= MAX_ROLES;
  const reviewer = useMemo(() => bots.find((b) => b.reviewer), [bots]);

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="역할 관리"
      subtitle={`역할 ${bots.length}/${MAX_ROLES} · 직책명·설명·아이콘·색을 바꾸고, 2개~8개 사이에서 추가·삭제합니다. 바꾼 건 바로 저장됩니다.`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant="outline"
              size="sm"
              data-testid="role-add"
              disabled={full}
              onClick={() => {
                const bot = engine.addRole();
                if (bot) setOpenRole(bot.role);
              }}
            >
              + 역할 추가 {full ? `(${MAX_ROLES}개가 최대)` : ""}
            </Button>
            {confirmReset ? (
              <>
                <Button
                  size="sm"
                  variant="danger"
                  data-testid="role-reset-confirm"
                  onClick={() => {
                    engine.resetRoles();
                    setConfirmReset(false);
                    setOpenRole("plan");
                  }}
                >
                  기본 5역할로 되돌리기
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>
                  취소
                </Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" data-testid="role-reset" onClick={() => setConfirmReset(true)}>
                기본 5역할로 초기화
              </Button>
            )}
          </div>
          <Button variant="primary" onClick={onClose} data-testid="role-close">
            닫기
          </Button>
        </div>
      }
    >
      <div className="mb-2 rounded-xl border border-line bg-[#FBF6EC] px-3 py-2 text-[11.5px] leading-relaxed text-ink-2">
        순서가 곧 라운드 순서입니다(▲▼). <b className="text-ink">1차 검수 담당</b>
        {reviewer ? `은 ${reviewer.label}(${reviewer.name})` : "이 아직 없습니다"} — 개발·화면 산출물을 이 역할이 먼저 봅니다.
        역할을 빼도 지난 대화·자료는 남습니다.
      </div>

      <div className="space-y-1.5">
        {bots.map((bot, i) => (
          <RoleRow
            key={bot.id}
            engine={engine}
            bot={bot}
            index={i}
            total={bots.length}
            open={openRole === bot.role}
            onToggle={() => setOpenRole((cur) => (cur === bot.role ? null : bot.role))}
          />
        ))}
      </div>

      <p className="mt-2 text-[11px] leading-snug text-ink-3">
        AI 연결(제공자·모델·키·프롬프트)은 헤더의 ⋯ <b>AI 연결 설정</b>에서 봇마다 따로 바꿉니다.
      </p>
    </Modal>
  );
}
