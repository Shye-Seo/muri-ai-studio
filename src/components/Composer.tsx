"use client";

import React, { useEffect, useRef, useState } from "react";
import type { Room } from "@/lib/types";
import type { MuriEngine } from "@/lib/engine";
import { roleDef } from "@/lib/roles";
import { QUICK_ACTIONS } from "@/lib/steer";
import { Button } from "./ui";

export function Composer({ engine, room }: { engine: MuriEngine; room: Room }) {
  const [text, setText] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);
  const running = room.state === "running";
  const awaiting = room.state === "awaiting_manual";
  const busy = running || awaiting;

  useEffect(() => {
    const onEdit = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setText(detail);
      taRef.current?.focus();
    };
    window.addEventListener("muri:edit-steer", onEdit);
    return () => window.removeEventListener("muri:edit-steer", onEdit);
  }, []);

  useEffect(() => {
    if (room.state === "paused" && room.stoppedCount > 0) taRef.current?.focus();
  }, [room.state, room.stoppedCount]);

  function insertMention(name: string) {
    setText((prev) => (prev.includes(`@${name}`) ? prev : `${prev}${prev && !prev.endsWith(" ") ? " " : ""}@${name} `));
    taRef.current?.focus();
  }

  async function submit() {
    const clean = text.trim();
    if (!clean) return;
    if (busy) {
      await engine.stop();
      await engine.steer(clean);
    } else {
      await engine.sendUser(clean);
    }
    setText("");
  }

  async function stopAndSpeak() {
    const clean = text.trim();
    await engine.stop();
    if (clean) {
      await engine.steer(clean);
      setText("");
    } else {
      taRef.current?.focus();
    }
  }

  return (
    <div className="border-t border-line bg-[#FBF6EC]/95 px-3 pb-2.5 pt-2 backdrop-blur sm:px-5 sm:pb-3">
      <div className="mx-auto max-w-[820px]">
        <div className="no-scrollbar mb-1.5 flex items-center gap-1 overflow-x-auto pb-0.5">
          <span className="flex-none text-[10.5px] font-semibold text-ink-3">지목</span>
          {room.messages.length >= 0 &&
            engine.state.bots.map((b) => {
              const role = roleDef(b.role);
              return (
                <button
                  key={b.id}
                  onClick={() => insertMention(b.name)}
                  className="flex-none rounded-full border px-2 py-[3px] text-[11.5px] font-semibold"
                  style={{ borderColor: `${role.color}44`, color: role.color, background: role.soft }}
                >
                  @{b.name}
                </button>
              );
            })}
          <button
            onClick={() => void engine.quickAction("wrong_direction")}
            className="flex-none rounded-full border border-line bg-panel px-2 py-[3px] text-[11.5px] text-ink-2 hover:border-coral hover:text-coral"
          >
            전원에게
          </button>
        </div>

        <div className="no-scrollbar mb-1.5 flex items-center gap-1 overflow-x-auto pb-0.5">
          {QUICK_ACTIONS.map((q) => (
            <button
              key={q.id}
              onClick={() => void engine.quickAction(q.id as "wrong_direction" | "too_long" | "skip_this" | "restart")}
              className="flex-none rounded-full border border-line-strong bg-panel px-2.5 py-[4px] text-[11.5px] text-ink-2 hover:border-coral hover:text-coral"
            >
              {q.label}
            </button>
          ))}
        </div>

        <div className="flex items-end gap-1.5 rounded-2xl border border-line-strong bg-white px-2.5 py-1.5 focus-within:border-coral">
          <textarea
            ref={taRef}
            data-testid="composer-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={1}
            placeholder={
              awaiting
                ? "수동 브릿지 카드에 답을 붙여넣으면 다음 턴으로 넘어갑니다"
                : running
                  ? "지금 턴을 끊고 이 문장으로 다시 시작"
                  : "목표나 지시를 한 줄로 · @모아 지목"
            }
            className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent px-1 py-1.5 text-[16px] leading-snug text-ink outline-none sm:text-[13.5px]"
            style={{ fontSize: 16 }}
          />
          <Button
            data-testid="send-button"
            variant="primary"
            onClick={() => void submit()}
            disabled={!text.trim()}
            aria-label="보내기"
            className="mb-0.5 h-8 w-8 !rounded-xl !px-0"
          >
            ↑
          </Button>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <p className="min-w-0 flex-1 truncate text-[10.5px] text-ink-3">
            {running ? (
              <>
                보내면 <b className="text-coral">지금 턴을 끊고</b> 이 문장으로 다시 시작합니다 · 턴 카운터는 유지
              </>
            ) : awaiting ? (
              <>수동 브릿지 대기 중 — 카드에서 답을 전달하세요</>
            ) : room.state === "done" ? (
              <>라운드가 닫혔습니다 · 자료함에서 결과를 꺼내 쓰세요</>
            ) : (
              <>Enter 전송 · Shift+Enter 줄바꿈 · 턴 {room.turn}/{room.rules.maxTurns}</>
            )}
          </p>
          <button
            data-testid="stop-and-speak"
            onClick={() => void stopAndSpeak()}
            className="flex flex-none items-center gap-1.5 rounded-xl bg-[#C4392A] px-3 py-2 text-[12.5px] font-semibold text-white hover:bg-[#a92f22]"
          >
            <span className="inline-block h-2 w-2 rounded-sm bg-white" aria-hidden /> 중단하고 말하기
          </button>
        </div>
      </div>
    </div>
  );
}
