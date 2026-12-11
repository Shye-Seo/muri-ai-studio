"use client";

import React from "react";
import type { Artifact, Room } from "@/lib/types";
import { roleDef } from "@/lib/roles";
import { buildPreviewDocument, isPreviewable } from "@/lib/devmonitor";
import { Markdown } from "./Markdown";
import { Badge, Button, CopyButton, Modal, formatBytes, hhmm } from "./ui";

const KIND_LABEL: Record<string, string> = {
  plan: "기획",
  spec: "요구사항",
  api: "API",
  schema: "스키마",
  design: "화면",
  code: "코드",
  quote: "견적",
  review: "검수",
  status: "진행",
  ref: "참고",
};

export function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? kind;
}

export function reviewBadge(state: Artifact["reviewState"]) {
  if (state === "pass") return <Badge tone="green">통과</Badge>;
  if (state === "conditional") return <Badge tone="amber">조건부</Badge>;
  if (state === "fail") return <Badge tone="red">반려</Badge>;
  if (state === "pending") return <Badge tone="blue">검수 중</Badge>;
  return <Badge tone="gray">미검수</Badge>;
}

export function downloadArtifact(a: Artifact) {
  const name = (a.path.split("/").pop() ?? "artifact").replace(/\.[a-z0-9]+$/i, "");
  const blob = new Blob([a.body], { type: a.kind === "code" ? "text/plain;charset=utf-8" : "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}${a.kind === "code" ? `.${(a.language || "txt").toLowerCase()}` : ".md"}`;
  link.click();
  URL.revokeObjectURL(url);
}

export function ArtifactDetail({
  artifact,
  room,
  onClose,
}: {
  artifact: Artifact | null;
  room: Room;
  onClose: () => void;
}) {
  if (!artifact) return null;
  const role = artifact.role ? roleDef(artifact.role) : null;
  const versions = room.artifacts.filter((x) => x.path === artifact.path);
  const isCode = artifact.kind === "code" || artifact.kind === "schema";

  return (
    <Modal
      open={Boolean(artifact)}
      onClose={onClose}
      wide
      title={artifact.title}
      subtitle={`${artifact.path} · v${artifact.version}${
        versions.length > 1 ? ` (같은 문서 ${versions.length}버전)` : ""
      }`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-ink-3">
            {role ? `${role.label} ${role.defaultName}` : "시스템"} · {hhmm(artifact.createdAt)} ·{" "}
            {formatBytes(artifact.body.length)}
          </span>
          <div className="flex flex-wrap gap-1.5">
            <CopyButton text={artifact.body} label="본문 복사" />
            <Button size="sm" variant="primary" onClick={() => downloadArtifact(artifact)} data-testid="artifact-download">
              {isCode ? `${(artifact.language || "txt").toLowerCase()} 다운로드` : ".md 다운로드"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <Badge tone="violet">{kindLabel(artifact.kind)}</Badge>
        {reviewBadge(artifact.reviewState)}
        {artifact.supersedes ? <Badge tone="gray">이전 버전 있음</Badge> : null}
      </div>
      {artifact.kind === "code" || artifact.kind === "schema" ? (
        <pre className="thin-scroll max-h-[62vh] overflow-auto rounded-xl bg-[#2b2620] p-3 text-[12px] leading-relaxed text-[#f6efe3]">
          <code>{artifact.body}</code>
        </pre>
      ) : (
        <Markdown text={artifact.body} className="text-[13.5px]" />
      )}
      {isPreviewable(artifact) ? (
        <div className="mt-3">
          <div className="mb-1 text-[11.5px] font-semibold text-ink-2">미리보기</div>
          <iframe
            title={`${artifact.title} 미리보기`}
            sandbox="allow-scripts"
            srcDoc={buildPreviewDocument(artifact)}
            className="h-[360px] w-full rounded-xl border border-line bg-white"
          />
        </div>
      ) : null}
    </Modal>
  );
}
