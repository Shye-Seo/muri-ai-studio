"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { BotConfig, ProviderId, RoleId } from "@/lib/types";
import type { MuriEngine } from "@/lib/engine";
import { PROVIDER_PRESETS, maskKey, providerPreset } from "@/lib/providers";
import { Avatar, Badge, Button, Modal } from "./ui";

const FREE_ORDER: ProviderId[] = ["google", "groq", "openrouter", "ollama"];

export function BotSettings({
  engine,
  role,
  onClose,
  onManageRoles,
}: {
  engine: MuriEngine;
  role: RoleId | null;
  onClose: () => void;
  onManageRoles?: () => void;
}) {
  const bots = engine.state.bots;
  const [selected, setSelected] = useState<RoleId>(role ?? bots[0]?.role ?? "plan");
  const bot = bots.find((b) => b.role === selected);
  const [draft, setDraft] = useState<BotConfig | null>(bot ?? null);
  const [testState, setTestState] = useState<{ kind: "idle" | "loading" | "ok" | "error"; message?: string }>({
    kind: "idle",
  });
  const [modelList, setModelList] = useState<string[] | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (role) setSelected(role);
  }, [role]);

  // 역할이 지워지면 남은 첫 역할로 옮긴다(빈 모달이 남지 않게)
  useEffect(() => {
    if (!bots.some((b) => b.role === selected) && bots.length) setSelected(bots[0].role);
  }, [bots, selected]);

  useEffect(() => {
    const next = engine.state.bots.find((b) => b.role === selected) ?? null;
    setDraft(next ? { ...next } : null);
    setTestState({ kind: "idle" });
    setModelList(null);
  }, [selected, engine]);

  const preset = useMemo(() => (draft ? providerPreset(draft.provider) : PROVIDER_PRESETS[0]), [draft]);
  const free = preset.free;

  if (!draft || !bot) return null;

  function patch(next: Partial<BotConfig>) {
    setDraft((d) => (d ? { ...d, ...next } : d));
  }

  function chooseProvider(id: ProviderId) {
    const p = providerPreset(id);
    patch({
      provider: id,
      model: p.models[0] ?? "",
      baseUrlOverride: id === "custom" ? draft?.baseUrlOverride ?? "" : undefined,
      manualSource: id === "manual_bridge" ? draft?.manualSource ?? p.models[0] : undefined,
    });
    setTestState({ kind: "idle" });
    setModelList(null);
  }

  function save() {
    const d = draft;
    if (!d) return;
    engine.updateBot(d.id, d);
    onClose();
  }

  async function testConnection() {
    const d = draft;
    if (!d) return;
    if (d.provider === "demo") {
      setTestState({ kind: "ok", message: "데모는 키 없이 바로 동작합니다." });
      return;
    }
    if (d.provider === "manual_bridge") {
      setTestState({ kind: "ok", message: "수동 브릿지는 이 봇 차례에 카드가 뜹니다(키 불필요)." });
      return;
    }
    setTestState({ kind: "loading" });
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: d.provider,
          model: d.model,
          baseUrl: d.baseUrlOverride,
          apiKey: d.apiKey,
          maxTokens: 16,
          temperature: 0,
          messages: [{ role: "user", content: "핑. 'ok' 한 단어로만 답해." }],
        }),
      });
      const data = (await res.json()) as { text?: string; error?: { code: string; message: string } };
      if (!res.ok || data.error) {
        const code = data.error?.code;
        setTestState({
          kind: "error",
          message:
            code === "auth"
              ? "401 키 오류 — 키를 다시 확인하세요."
              : code === "limit"
                ? "429 한도·과금 — 무료 한도 소진 또는 결제 필요."
                : code === "network"
                  ? "연결 실패 — 주소·Ollama 실행 여부를 확인하세요."
                  : `실패(${res.status}) ${data.error?.message?.slice(0, 120) ?? ""}`,
        });
        return;
      }
      setTestState({ kind: "ok", message: `연결됨 · 응답: ${(data.text ?? "").slice(0, 40)}` });
    } catch (error) {
      setTestState({ kind: "error", message: error instanceof Error ? error.message : "연결 실패" });
    }
  }

  async function loadModels() {
    const d = draft;
    if (!d) return;
    setModelList(null);
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider: d.provider, apiKey: d.apiKey, baseUrl: d.baseUrlOverride }),
      });
      const data = (await res.json()) as { models?: string[]; error?: string };
      if (data.models?.length) setModelList(data.models);
      else setTestState({ kind: "error", message: data.error ? `모델 목록 실패: ${data.error}` : "모델 목록이 비었습니다" });
    } catch {
      setTestState({ kind: "error", message: "모델 목록을 읽지 못했습니다(프리셋을 직접 쓰세요)" });
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="AI 연결 설정"
      subtitle={`역할 ${bots.length}개 · 역할마다 어떤 AI를 앉힐지 정합니다. 직책명·개수는 역할 관리에서 바꿉니다.`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 text-[12px] text-ink-2">
            <input
              type="checkbox"
              checked={draft.muted}
              onChange={(e) => patch({ muted: e.target.checked })}
              className="h-4 w-4 accent-[#E2643F]"
            />
            이 봇 음소거 (턴 건너뜀)
          </label>
          <div className="flex gap-1.5">
            <Button variant="ghost" onClick={onClose}>
              닫기
            </Button>
            <Button variant="primary" onClick={save} data-testid="bot-save">
              저장
            </Button>
          </div>
        </div>
      }
    >
      <div className="no-scrollbar mb-3 flex gap-1 overflow-x-auto">
        {bots.map((b) => {
          const active = b.role === selected;
          return (
            <button
              key={b.id}
              data-testid={`bot-tab-${b.role}`}
              onClick={() => setSelected(b.role)}
              className={`flex flex-none items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12px] font-semibold ${
                active ? "border-coral bg-coral-soft text-coral" : "border-line bg-panel text-ink-2"
              }`}
            >
              <Avatar label={b.emoji} color={b.color} size={18} />
              {b.name}
            </button>
          );
        })}
        {onManageRoles ? (
          <button
            onClick={onManageRoles}
            data-testid="open-role-manager"
            className="flex flex-none items-center gap-1 rounded-xl border border-dashed border-line-strong px-2.5 py-1.5 text-[12px] font-semibold text-ink-3 hover:border-coral hover:text-coral"
          >
            + 역할 관리
          </button>
        ) : null}
      </div>

      <div className="mb-3 rounded-xl border border-teal/30 bg-teal-soft/60 px-3 py-2.5">
        <div className="text-[12px] font-bold text-teal">무료로 쓰는 방법</div>
        <div className="mt-1 grid gap-1 sm:grid-cols-2">
          {FREE_ORDER.map((id) => {
            const p = providerPreset(id);
            return (
              <button
                key={id}
                onClick={() => chooseProvider(id)}
                className="flex items-center justify-between gap-1 rounded-lg border border-line bg-panel px-2 py-1 text-left hover:border-teal"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[11.5px] font-semibold text-ink">{p.short}</span>
                  <span className="block truncate text-[10px] text-ink-3">{p.note.slice(0, 44)}</span>
                </span>
                <Badge tone="green">{p.tag}</Badge>
              </button>
            );
          })}
        </div>
        <button
          onClick={() => chooseProvider("manual_bridge")}
          data-testid="choose-manual-bridge"
          className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-lg border-2 border-dashed border-amber/50 bg-[#FFFBF0] px-2.5 py-1.5 text-left hover:border-amber"
        >
          <span className="min-w-0">
            <span className="block text-[11.5px] font-bold text-[#8a5d07]">피클·뮤즈를 이 봇 자리에 (수동 브릿지)</span>
            <span className="block text-[10px] text-ink-3">
              공개 API가 없어도 됩니다. 차례가 되면 질문을 복사해 붙여넣고, 답을 다시 붙여넣으면 그 봇의 말이 됩니다.
            </span>
          </span>
          <Badge tone="amber">무료</Badge>
        </button>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="block">
          <span className="text-[11.5px] font-semibold text-ink-2">이름</span>
          <input
            value={draft.name}
            onChange={(e) => patch({ name: e.target.value })}
            className="mt-1 w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-[16px] outline-none focus:border-coral sm:text-[13px]"
          />
        </label>

        <label className="block">
          <span className="text-[11.5px] font-semibold text-ink-2">제공자</span>
          <select
            data-testid="provider-select"
            value={draft.provider}
            onChange={(e) => chooseProvider(e.target.value as ProviderId)}
            className="mt-1 w-full rounded-xl border border-line-strong bg-white px-2.5 py-2 text-[16px] outline-none focus:border-coral sm:text-[13px]"
          >
            {PROVIDER_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} · {p.tag}
              </option>
            ))}
          </select>
        </label>

        {draft.provider === "manual_bridge" ? (
          <label className="block">
            <span className="text-[11.5px] font-semibold text-ink-2">어느 앱에서 답을 받아오나요</span>
            <select
              value={draft.model}
              onChange={(e) => patch({ model: e.target.value, manualSource: e.target.value })}
              className="mt-1 w-full rounded-xl border border-line-strong bg-white px-2.5 py-2 text-[16px] sm:text-[13px]"
            >
              {(preset.manualSources ?? ["피클", "뮤즈"]).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[10.5px] text-ink-3">
              봇 이름은 그대로 두고, 이 앱의 답을 그 봇 발언으로 기록합니다.
            </span>
          </label>
        ) : (
          <label className="block">
            <span className="text-[11.5px] font-semibold text-ink-2">모델</span>
            <div className="mt-1 flex gap-1">
              <input
                value={draft.model}
                onChange={(e) => patch({ model: e.target.value })}
                list={`models-${selected}`}
                className="w-full rounded-xl border border-line-strong bg-white px-3 py-2 text-[16px] outline-none focus:border-coral sm:text-[13px]"
              />
              <datalist id={`models-${selected}`}>
                {(modelList ?? preset.models).map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <Button size="sm" variant="outline" onClick={() => void loadModels()}>
                새로고침
              </Button>
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {(modelList ?? preset.models).slice(0, 4).map((m) => (
                <button
                  key={m}
                  onClick={() => patch({ model: m })}
                  className={`rounded-full border px-1.5 py-[1px] text-[10px] ${
                    draft.model === m ? "border-coral text-coral" : "border-line text-ink-3"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </label>
        )}

        {draft.provider !== "demo" && draft.provider !== "manual_bridge" ? (
          <>
            <label className="block sm:col-span-2">
              <span className="text-[11.5px] font-semibold text-ink-2">
                API 키 {free ? <span className="text-teal">· 무료 티어 가능</span> : <span className="text-amber">· 유료</span>}
              </span>
              <div className="mt-1 flex gap-1">
                <input
                  type={showKey ? "text" : "password"}
                  value={draft.apiKey}
                  onChange={(e) => patch({ apiKey: e.target.value })}
                  placeholder={preset.docs ? `발급: ${preset.docs}` : "API 키"}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-xl border border-line-strong bg-white px-3 py-2 font-mono text-[16px] outline-none focus:border-coral sm:text-[12.5px]"
                />
                <Button size="sm" variant="ghost" onClick={() => setShowKey((v) => !v)}>
                  {showKey ? "가리기" : "보기"}
                </Button>
              </div>
              <span className="mt-1 block text-[10.5px] text-ink-3">
                저장된 키: <b>{maskKey(draft.apiKey)}</b> · 브라우저 localStorage 에만 저장되고 서버에는 저장하지 않습니다
                (요청 때만 전달). 비워두면 서버에 설정한 키(Vercel 환경변수)를 씁니다.
              </span>
            </label>

            {(draft.provider === "custom" || draft.provider === "ollama") && (
              <label className="block sm:col-span-2">
                <span className="text-[11.5px] font-semibold text-ink-2">주소(OpenAI 호환)</span>
                <input
                  value={draft.baseUrlOverride ?? preset.baseUrl}
                  onChange={(e) => patch({ baseUrlOverride: e.target.value })}
                  placeholder="http://localhost:11434/v1"
                  className="mt-1 w-full rounded-xl border border-line-strong bg-white px-3 py-2 font-mono text-[16px] outline-none focus:border-coral sm:text-[12.5px]"
                />
                <span className="mt-1 block text-[10.5px] text-ink-3">
                  폰에서 접속할 때는 PC의 IP 로 바꾸세요. https 또는 로컬/사설망만 허용됩니다.
                </span>
              </label>
            )}

            <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="dark" onClick={() => void testConnection()} data-testid="test-connection">
                연결 테스트
              </Button>
              {testState.kind === "loading" ? <span className="text-[11.5px] text-ink-3">확인 중…</span> : null}
              {testState.kind === "ok" ? <Badge tone="green">{testState.message}</Badge> : null}
              {testState.kind === "error" ? <Badge tone="red">{testState.message}</Badge> : null}
              {preset.docs ? (
                <a href={preset.docs} target="_blank" rel="noreferrer" className="text-[11px] text-coral underline">
                  키 발급 페이지
                </a>
              ) : null}
            </div>
          </>
        ) : (
          <div className="sm:col-span-2 rounded-xl border border-line bg-[#FBF6EC] px-3 py-2 text-[11.5px] text-ink-2">
            {preset.note}
          </div>
        )}

        <label className="block">
          <span className="text-[11.5px] font-semibold text-ink-2">창의성 {draft.temperature.toFixed(1)}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.1}
            value={draft.temperature}
            onChange={(e) => patch({ temperature: Number(e.target.value) })}
            className="mt-1 w-full accent-[#E2643F]"
          />
        </label>
        <label className="block">
          <span className="text-[11.5px] font-semibold text-ink-2">출력 한도 {draft.maxTokens} 토큰</span>
          <input
            type="range"
            min={300}
            max={3000}
            step={100}
            value={draft.maxTokens}
            onChange={(e) => patch({ maxTokens: Number(e.target.value) })}
            className="mt-1 w-full accent-[#E2643F]"
          />
        </label>

        <div className="sm:col-span-2">
          <button onClick={() => setShowPrompt((v) => !v)} className="text-[11.5px] font-semibold text-ink-2 hover:text-ink">
            역할 프롬프트 {showPrompt ? "▴" : "▾"}
          </button>
          {showPrompt ? (
            <textarea
              value={draft.systemPrompt}
              onChange={(e) => patch({ systemPrompt: e.target.value })}
              rows={5}
              className="mt-1 w-full resize-y rounded-xl border border-line-strong bg-white px-3 py-2 text-[16px] leading-relaxed outline-none focus:border-coral sm:text-[12.5px]"
            />
          ) : null}
          <p className="mt-1 text-[10.5px] text-ink-3">
            비우면 {bot.label} 역할의 기본 프롬프트를 씁니다. 이 자리에서만 쓰이는 지시를 넣어도 됩니다.
          </p>
        </div>
      </div>
    </Modal>
  );
}
