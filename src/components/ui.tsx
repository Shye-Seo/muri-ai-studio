"use client";

import React, { useEffect, useRef, useState } from "react";

/* ---------------------------------- 배지 ---------------------------------- */

export function Dot({ tone = "gray" }: { tone?: "green" | "blue" | "gray" | "amber" | "red" | "coral" }) {
  const color =
    tone === "green"
      ? "#0F9384"
      : tone === "blue"
        ? "#2F6C9E"
        : tone === "amber"
          ? "#B47A0B"
          : tone === "red"
            ? "#C4392A"
            : tone === "coral"
              ? "#E2643F"
              : "#A79B8B";
  return <span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} aria-hidden />;
}

export function Badge({
  children,
  tone = "gray",
  className = "",
}: {
  children: React.ReactNode;
  tone?: "green" | "blue" | "gray" | "amber" | "red" | "coral" | "violet";
  className?: string;
}) {
  const map: Record<string, string> = {
    green: "bg-teal-soft text-teal",
    blue: "bg-blue-soft text-blue",
    gray: "bg-[#F1E9DC] text-ink-2",
    amber: "bg-amber-soft text-amber",
    red: "bg-red-soft text-red",
    coral: "bg-coral-soft text-coral",
    violet: "bg-violet-soft text-violet",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[11px] font-semibold leading-4 ${map[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/* --------------------------------- 아바타 --------------------------------- */

export function Avatar({
  label,
  color,
  soft,
  size = 34,
  square = true,
}: {
  label: string;
  color: string;
  soft?: string;
  size?: number;
  square?: boolean;
}) {
  return (
    <span
      className="inline-flex flex-none items-center justify-center font-semibold"
      style={{
        width: size,
        height: size,
        borderRadius: square ? Math.round(size * 0.32) : 999,
        background: color,
        color: soft ?? "#fff",
        fontSize: Math.round(size * 0.42),
      }}
    >
      {label.slice(0, 1)}
    </span>
  );
}

/* --------------------------------- 버튼 ---------------------------------- */

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "outline" | "danger" | "dark" | "soft";
  size?: "sm" | "md";
};

export function Button({ variant = "outline", size = "md", className = "", children, ...rest }: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45";
  const sizes = size === "sm" ? "px-2.5 py-1.5 text-[12px]" : "px-3.5 py-2 text-[13.5px]";
  const variants: Record<string, string> = {
    primary: "bg-coral text-white hover:bg-[#cf5533]",
    ghost: "bg-transparent text-ink-2 hover:bg-[#F1E9DC]",
    outline: "border border-line-strong bg-panel text-ink hover:bg-[#F7F1E6]",
    danger: "bg-[#C4392A] text-white hover:bg-[#a92f22]",
    dark: "bg-[#241F1A] text-[#FFFCF7] hover:bg-[#3a322a]",
    soft: "bg-coral-soft text-coral hover:bg-[#f8d9ce]",
  };
  return (
    <button className={`${base} ${sizes} ${variants[variant]} ${className}`} {...rest}>
      {children}
    </button>
  );
}

/* --------------------------------- 모달 ---------------------------------- */

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#241f1a]/35 p-0 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-panel shadow-pop sm:rounded-2xl ${
          wide ? "sm:max-w-3xl" : "sm:max-w-lg"
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <h2 className="jua text-[17px] leading-tight">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-[12px] text-ink-3">{subtitle}</p> : null}
          </div>
          <button
            onClick={onClose}
            aria-label="닫기"
            className="rounded-lg px-2 py-1 text-[18px] leading-none text-ink-3 hover:bg-[#F1E9DC]"
          >
            ×
          </button>
        </div>
        <div ref={ref} className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {children}
        </div>
        {footer ? <div className="border-t border-line px-4 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

/* ------------------------------- 복사 버튼 -------------------------------- */

export function CopyButton({
  text,
  label = "복사",
  className = "",
  variant = "outline",
}: {
  text: string;
  label?: string;
  className?: string;
  variant?: ButtonProps["variant"];
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  return (
    <Button type="button" size="sm" variant={variant} className={className} onClick={copy} data-testid="copy-prompt">
      {copied ? "복사됨 ✓" : label}
    </Button>
  );
}

/* -------------------------------- 시간 포맷 -------------------------------- */

export function hhmm(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
  } catch {
    return "";
  }
}

export function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return "방금";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}분 전`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}시간 전`;
  return `${Math.floor(diff / 86_400_000)}일 전`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n}B`;
  return `${(n / 1024).toFixed(1)}KB`;
}
