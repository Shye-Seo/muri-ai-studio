"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { Message, Room } from "@/lib/types";
import { roleDef } from "@/lib/roles";
import { verdictLabel } from "@/lib/review";
import type { MuriEngine } from "@/lib/engine";
import { Markdown } from "./Markdown";
import { Avatar, Badge, Button, CopyButton, hhmm } from "./ui";

/* ------------------------------ 산출물 말풍선 카드 ------------------------------ */

function ArtifactChips({
  room,
  ids,
  onOpen,
}: {
  room: Room;
  ids: string[];
  onOpen: (id: string) => void;
}) {
  const items = room.artifacts.filter((a) => ids.includes(a.id));
  if (!items.length) return null;
  return (
    <div className="mt-2 space-y-1.5">
      {items.map((a) => (
        <button
          key={a.id}
          onClick={() => onOpen(a.id)}
          className="flex w-full items-center gap-2 rounded-xl border border-line bg-[#FBF6EC] px-3 py-2 text-left hover:border-line-strong"
        >
          <span className="text-[13px]" aria-hidden>
            {a.kind === "code" ? "⌘" : a.kind === "design" ? "◲" : a.kind === "quote" ? "₩" : a.kind === "review" ? "✓" : "▤"}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-semibold text-ink">{a.title}</span>
            <span className="block truncate text-[11px] text-ink-3">
              {a.path} · v{a.version}
            </span>
          </span>
          <Badge tone="green">자료함 저장</Badge>
        </button>
      ))}
    </div>
  );
}

/* --------------------------------- 검수 카드 --------------------------------- */

function ReviewCard({ msg, engine }: { msg: Message; engine: MuriEngine }) {
  const review = msg.meta.review;
  const [openChecks, setOpenChecks] = useState(false);
  if (!review) return null;
  const tone = review.verdict === "PASS" ? "green" : review.verdict === "CONDITIONAL" ? "amber" : "red";
  const decided = Boolean(msg.meta.steerStatus === "confirmed");

  return (
    <div data-testid="review-card" className="overflow-hidden rounded-2xl border border-amber/40 bg-[#FDF8EC] shadow-card">
      <div className="flex items-center justify-between gap-2 border-b border-amber/25 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-[12px] font-semibold text-amber">✦ {review.title}</span>
          {review.downgraded ? <Badge tone="red">근거 부족 → 조건부</Badge> : null}
        </div>
        <Badge tone={tone}>
          {verdictLabel(review.verdict)}
          {review.verdict === "CONDITIONAL" && review.items.some((i) => i.status !== "pass")
            ? ` · ${review.items.filter((i) => i.status !== "pass").length}건`
            : ""}
        </Badge>
      </div>
      <div className="px-3.5 py-2.5">
        <div className="mb-1.5 text-[11px] text-ink-3">
          {review.target ? `${review.target} · ` : ""}수용 기준 대조 · 근거 필수
        </div>
        <ul className="space-y-1.5">
          {review.items.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-[13px] leading-snug">
              <span
                className={`mt-[2px] inline-flex h-4 w-4 flex-none items-center justify-center rounded-full text-[10px] font-bold text-white ${
                  item.status === "pass" ? "bg-teal" : item.status === "warn" ? "bg-amber" : "bg-red"
                }`}
                aria-label={item.status === "pass" ? "통과" : item.status === "warn" ? "주의" : "실패"}
              >
                {item.status === "pass" ? "✓" : "!"}
              </span>
              <span className="min-w-0">
                <span className="text-ink">{item.label}</span>
                <span className="ml-1 block text-[11.5px] text-ink-3 sm:inline sm:ml-1.5">
                  {item.evidence ? `근거: ${item.evidence}` : "근거 없음"}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {review.request ? (
          <div className="mt-2.5 rounded-xl border border-dashed border-amber/50 bg-white/60 px-2.5 py-2 text-[12.5px] text-ink-2">
            <b className="text-amber">요구</b> · {review.request}
          </div>
        ) : null}
        {review.mechanical?.length ? (
          <div className="mt-2">
            <button onClick={() => setOpenChecks((v) => !v)} className="text-[11.5px] font-semibold text-ink-3 hover:text-ink">
              기계적 체크 {review.mechanical.filter((c) => c.ok).length}/{review.mechanical.length} 통과{" "}
              {openChecks ? "▴" : "▾"}
            </button>
            {openChecks ? (
              <ul className="mt-1 grid gap-1 sm:grid-cols-2">
                {review.mechanical.map((c, i) => (
                  <li key={i} className="flex items-center gap-1.5 text-[11.5px] text-ink-2">
                    <span className={c.ok ? "text-teal" : "text-red"}>{c.ok ? "✓" : "✕"}</span>
                    <span className="truncate">{c.label}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-ink-3">
            {msg.meta.model} · {hhmm(msg.createdAt)} · 검수 응답 600토큰 이내
          </span>
          <div className="flex gap-1.5">
            <Button size="sm" variant="dark" onClick={() => engine.humanReviewDecision(msg.id, "request")} disabled={decided}>
              수정 요구
            </Button>
            <Button size="sm" variant="outline" onClick={() => engine.humanReviewDecision(msg.id, "pass")} disabled={decided}>
              그대로 통과
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- 개입 카드 -------------------------------- */

function SteerCard({ msg, engine }: { msg: Message; engine: MuriEngine }) {
  const interp = msg.meta.interpretation;
  const status = msg.meta.steerStatus ?? "pending";
  return (
    <div data-testid="steer-card" className="rounded-2xl border border-coral/35 bg-[#FDF1EC] px-3.5 py-3 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[12px] font-semibold text-coral">
          <span className="inline-block h-2 w-2 rounded-sm bg-coral" aria-hidden /> 승혜 님이 중단하고 바로 말했습니다
        </span>
        <span className="text-[11px] text-ink-3">{hhmm(msg.createdAt)}</span>
      </div>
      <p className={`mt-1.5 text-[14px] ${status === "superseded" ? "text-ink-3 line-through" : "text-ink"}`}>
        “{msg.body}”
      </p>
      {interp ? (
        <div className="mt-2 rounded-xl border border-line bg-panel/80 px-2.5 py-1.5 text-[12px] text-ink-2">
          <b className="text-ink">운영 해석</b> → {interp.target} 우선 · {interp.scope} · 이전 기준 지시 {interp.replaced}건 대체 ·
          턴 카운터 유지
          {status === "superseded" ? <Badge tone="gray" className="ml-1">대체됨</Badge> : null}
          {status === "confirmed" ? <Badge tone="green" className="ml-1">반영됨</Badge> : null}
        </div>
      ) : null}
      {status === "pending" ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Button size="sm" variant="dark" onClick={() => engine.confirmSteer(msg.id)}>
            이대로 재개
          </Button>
          <Button size="sm" variant="outline" onClick={() => engine.editSteer(msg.id)}>
            문장 고치기
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------ 수동 브릿지 카드 ------------------------------ */

export function ManualBridgeCard({ msg, engine }: { msg: Message; engine: MuriEngine }) {
  const [text, setText] = useState("");
  const [showPrompt, setShowPrompt] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const pending = msg.state === "awaiting_manual";
  const prompt = msg.meta.manualPrompt ?? "";
  const source = msg.meta.manualSource ?? "피클";

  async function submit() {
    if (!text.trim() || submitting) return;
    setSubmitting(true);
    await engine.submitManual(msg.id, text);
    setSubmitting(false);
    setText("");
  }

  return (
    <div
      data-testid="manual-bridge-card"
      className="overflow-hidden rounded-2xl border-2 border-dashed border-[#B47A0B]/55 bg-[#FFFBF0] shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#B47A0B]/25 bg-[#FAEECF]/70 px-3.5 py-2.5">
        <span className="text-[12.5px] font-semibold text-[#8a5d07]">
          ⏸ {msg.body} <span className="font-normal">— 이 봇 차례에서 자동 호출을 멈췄습니다</span>
        </span>
        <Badge tone="amber">{source} · 수동 브릿지</Badge>
      </div>

      <div className="px-3.5 py-3">
        <ol className="mb-2.5 space-y-1 text-[12.5px] text-ink-2">
          <li>
            <b className="text-ink">1.</b> 아래 <b>[질문 프롬프트 복사]</b>를 누르고 {source} 앱에 붙여넣습니다.
          </li>
          <li>
            <b className="text-ink">2.</b> {source} 답변을 통째로 복사해 아래 칸에 붙여넣습니다.
          </li>
          <li>
            <b className="text-ink">3.</b> <b>[답변 전달하고 계속]</b> — 그 답이 이 봇의 말풍선으로 기록되고 다음 봇에게 바통이
            넘어갑니다.
          </li>
        </ol>

        <div className="flex flex-wrap items-center gap-1.5">
          <CopyButton text={prompt} label="질문 프롬프트 복사" variant="soft" />
          <Button size="sm" variant="ghost" onClick={() => setShowPrompt((v) => !v)}>
            {showPrompt ? "프롬프트 접기" : "프롬프트 미리보기"}
          </Button>
          {pending ? (
            <Button size="sm" variant="ghost" onClick={() => engine.skipManual(msg.id)}>
              이 역할은 건너뛰기
            </Button>
          ) : (
            <Badge tone="green">전달 완료</Badge>
          )}
        </div>

        {showPrompt ? (
          <pre className="thin-scroll mt-2 max-h-56 overflow-auto rounded-xl bg-[#2b2620] p-3 text-[11.5px] leading-relaxed text-[#f6efe3]">
            {prompt}
          </pre>
        ) : null}

        {pending ? (
          <div className="mt-2.5">
            <textarea
              data-testid="manual-answer-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={4}
              placeholder={`${source}에서 받은 답변을 여기에 붙여넣으세요`}
              className="w-full resize-y rounded-xl border border-line-strong bg-white px-3 py-2 text-[16px] leading-relaxed text-ink outline-none focus:border-coral sm:text-[13.5px]"
              style={{ fontSize: 16 }}
            />
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-ink-3">붙여넣은 내용은 이 브라우저에만 저장됩니다.</span>
              <Button
                data-testid="manual-submit"
                variant="primary"
                onClick={submit}
                disabled={!text.trim() || submitting}
              >
                {submitting ? "기록 중…" : "답변 전달하고 계속"}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* --------------------------------- 말풍선 --------------------------------- */

function Bubble({
  msg,
  room,
  engine,
  onOpenArtifact,
}: {
  msg: Message;
  room: Room;
  engine: MuriEngine;
  onOpenArtifact: (id: string) => void;
}) {
  if (msg.kind === "system") {
    return (
      <div className="mx-auto my-1 max-w-[92%] rounded-full bg-[#EFE7D9] px-3 py-1 text-center text-[11.5px] text-ink-2">
        {msg.body}
      </div>
    );
  }
  if (msg.kind === "review") return <ReviewCard msg={msg} engine={engine} />;
  if (msg.kind === "steer") return <SteerCard msg={msg} engine={engine} />;
  if (msg.kind === "manual_request") return <ManualBridgeCard msg={msg} engine={engine} />;

  if (msg.author === "user") {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
          <span>{hhmm(msg.createdAt)}</span>
          <span className="font-semibold text-ink-2">승혜</span>
        </div>
        <div className="max-w-[88%] rounded-2xl rounded-tr-md border border-coral/25 bg-coral-soft px-3.5 py-2 text-[14px] text-ink md-body">
          {msg.body}
        </div>
      </div>
    );
  }

  const bot = engine.state.bots.find((b) => b.id === msg.botId) ?? engine.state.bots.find((b) => b.role === msg.role);
  const role = bot ?? (msg.role ? roleDef(msg.role) : null);
  const botName = bot?.name ?? role?.name ?? "봇";
  const streaming = msg.state === "streaming";
  const cancelled = msg.state === "cancelled";

  return (
    <div className="flex gap-2.5">
      <Avatar label={role?.emoji ?? "?"} color={role?.color ?? "#888"} size={32} />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-1.5">
          <span className="text-[13px] font-bold text-ink">{botName}</span>
          {role ? (
            <span
              className="rounded-full px-1.5 py-[1px] text-[10.5px] font-semibold"
              style={{ background: role.soft, color: role.color }}
            >
              {role.short}
            </span>
          ) : null}
          {msg.meta.manual ? <Badge tone="amber">{msg.meta.manualSource ?? "수동"} 기록</Badge> : null}
          {cancelled ? <Badge tone="red">중단됨</Badge> : null}
          {msg.meta.error ? <Badge tone="red">호출 실패</Badge> : null}
          <span className="ml-auto text-[11px] text-ink-3">
            {hhmm(msg.createdAt)}
            {msg.meta.tokens ? ` · ${msg.meta.tokens.toLocaleString()} 토큰` : ""}
          </span>
        </div>
        <div
          className={`rounded-2xl rounded-tl-md border px-3.5 py-2.5 shadow-[0_1px_2px_rgba(60,44,28,.05)] ${
            msg.meta.manual ? "border-amber/40 bg-[#FFFCF4]" : "border-line bg-panel"
          }`}
        >
          {msg.meta.error ? (
            <p className="text-[13px] text-red">
              {msg.meta.error.code === "auth"
                ? "키 오류(401)"
                : msg.meta.error.code === "limit"
                  ? "한도·과금(429)"
                  : msg.meta.error.code === "network"
                    ? "연결 실패"
                    : "제공자 오류"}{" "}
              — 봇 설정에서 확인하세요.
            </p>
          ) : null}
          {streaming && !msg.body ? (
            <span className="flex items-center gap-1 py-1" aria-label="작성 중">
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-ink-3" />
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-ink-3" style={{ animationDelay: "0.15s" }} />
              <span className="typing-dot h-1.5 w-1.5 rounded-full bg-ink-3" style={{ animationDelay: "0.3s" }} />
            </span>
          ) : (
            <Markdown text={msg.body} />
          )}
          {streaming && msg.body ? <span className="ml-0.5 inline-block h-3.5 w-[2px] animate-pulse bg-coral align-middle" /> : null}
          {msg.meta.artifactIds?.length ? (
            <ArtifactChips room={room} ids={msg.meta.artifactIds} onOpen={onOpenArtifact} />
          ) : null}
        </div>
        {msg.meta.cost ? <div className="mt-1 text-[10.5px] text-ink-3">${msg.meta.cost.toFixed(4)}</div> : null}
      </div>
    </div>
  );
}

/* -------------------------------- 스트림 -------------------------------- */

export function ChatStream({
  room,
  engine,
  onOpenArtifact,
}: {
  room: Room;
  engine: MuriEngine;
  onOpenArtifact: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const lastId = room.messages[room.messages.length - 1]?.id;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (stick.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [lastId, room.messages.length, room.state]);

  function onScroll() {
    const el = ref.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
  }

  const firstUser = useMemo(() => room.messages.findIndex((m) => m.author === "user"), [room.messages]);
  const reviewers = engine.state.bots.filter((b) => b.reviewer);
  const reviewer = reviewers[0] ?? null;
  const roleCount = engine.state.bots.length;

  return (
    <div
      ref={ref}
      onScroll={onScroll}
      data-testid="chat-stream"
      className="thin-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 sm:px-5"
    >
      <div className="mx-auto flex max-w-[820px] flex-col gap-3.5 pb-2">
        {room.goal ? (
          <div className="rounded-2xl border border-line bg-panel/70 px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-ink-3">방 목표</div>
            <div className="text-[13.5px] font-semibold text-ink">{room.goal}</div>
            <div className="mt-0.5 text-[11.5px] text-ink-3">
              최대 {room.rules.maxTurns}턴 · 1차 검수 {reviewer ? reviewer.label : "없음"} · 사람 승인 1회
            </div>
          </div>
        ) : null}

        {room.messages.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line-strong bg-panel/60 px-4 py-6 text-center">
            <div className="jua text-[16px] text-ink">한 줄 목표를 적으면 {roleCount}역할이 움직입니다</div>
            <p className="mx-auto mt-1 max-w-[420px] text-[12.5px] text-ink-3">
              지금은 <b>데모 시뮬레이션</b>이라 키 없이 바로 돌아갑니다. 봇 설정에서 Gemini·Groq·OpenRouter·Ollama 같은
              무료 모델을 붙이거나, 피클·뮤즈를 <b>수동 브릿지</b>로 앉힐 수 있습니다.
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {["리뷰 요약 + 구매 흐름 정리", "동네 독서모임 신청 페이지", "가계부 앱 1차 화면"].map((g) => (
                <button
                  key={g}
                  onClick={() => void engine.sendUser(g)}
                  className="rounded-full border border-line-strong bg-panel px-2.5 py-1 text-[12px] text-ink-2 hover:border-coral hover:text-coral"
                >
                  {g}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {room.messages.map((m, idx) => (
          <React.Fragment key={m.id}>
            {idx === firstUser && firstUser > 0 ? (
              <div className="flex items-center gap-2 text-[11px] text-ink-3">
                <span className="h-px flex-1 bg-line" />
                이전 메시지 {firstUser}개
                <span className="h-px flex-1 bg-line" />
              </div>
            ) : null}
            <Bubble msg={m} room={room} engine={engine} onOpenArtifact={onOpenArtifact} />
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}
