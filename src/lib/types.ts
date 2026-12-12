/** 역할 id — 기본은 plan·dev·design·ops·biz 이고, 사용자가 추가한 역할은 role_xxx 다. */
export type RoleId = string;

export type ProviderId =
  | "demo"
  | "google"
  | "groq"
  | "openrouter"
  | "ollama"
  | "openai"
  | "anthropic"
  | "custom"
  | "manual_bridge";

export type ArtifactKind =
  | "plan"
  | "spec"
  | "api"
  | "schema"
  | "design"
  | "code"
  | "quote"
  | "review"
  | "status"
  | "ref";

export interface BotConfig {
  id: string;
  role: RoleId;
  name: string;
  /** 직책명 — 예: 기획담당 */
  label: string;
  /** 짧은 이름 — 예: 기획 */
  short: string;
  /** 아바타에 찍는 한 글자 */
  emoji: string;
  color: string;
  soft: string;
  /** 역할 한 줄 설명 */
  summary: string;
  /** 1차 검수 담당인가 (방 전체에서 하나만 true) */
  reviewer: boolean;
  /** 기본 5역할인가 (초기화·삭제 안내에 쓴다) */
  builtin: boolean;
  /** 초기화했을 때 돌아갈 기본 봇 이름 */
  builtinDefaultName?: string;
  provider: ProviderId;
  model: string;
  baseUrlOverride?: string;
  apiKey: string;
  temperature: number;
  maxTokens: number;
  systemPrompt: string;
  muted: boolean;
  /** 수동 브릿지일 때 어느 앱에서 답을 받아오는지 (피클 · 뮤즈 · ChatGPT 웹 …) */
  manualSource?: string;
}

export interface RoomRules {
  maxTurns: number;
  maxConsecutive: number;
  maxCostUsd: number;
  mode: "mention" | "round";
}

export type RoomState =
  | "idle"
  | "running"
  | "paused"
  | "awaiting_manual"
  | "awaiting_approval"
  | "done"
  | "stopped";

export type StopReason = "max_turns" | "max_cost" | "no_progress" | "paused" | "failed" | "complete" | "stopped_by_user";

export type MessageKind = "chat" | "user" | "steer" | "review" | "manual_request" | "system" | "artifact";

export interface TurnTask {
  id?: string;
  title: string;
  status: "todo" | "doing" | "done" | "blocked";
}

export interface MessageMeta {
  model?: string;
  provider?: ProviderId;
  tokens?: number;
  cost?: number;
  next?: RoleId | null;
  targetRole?: RoleId;
  review?: ReviewResult;
  interpretation?: SteerInterpretation;
  steerStatus?: "pending" | "confirmed" | "superseded";
  manualPrompt?: string;
  manualSource?: string;
  manual?: boolean;
  error?: { code: string; message: string };
  chips?: string[];
  quickAction?: QuickActionId;
  artifactIds?: string[];
  task?: TurnTask;
}

export interface Message {
  id: string;
  roomId: string;
  kind: MessageKind;
  author: "user" | "bot" | "system";
  botId?: string;
  role?: RoleId;
  body: string;
  turn: number;
  createdAt: string;
  state: "streaming" | "done" | "cancelled" | "error" | "awaiting_manual";
  meta: MessageMeta;
}

export interface Artifact {
  id: string;
  roomId: string;
  kind: ArtifactKind;
  title: string;
  path: string;
  version: number;
  body: string;
  language?: string;
  botId?: string;
  role?: RoleId;
  turn: number;
  reviewState: "none" | "pending" | "pass" | "conditional" | "fail";
  reviewOf?: string;
  supersedes?: string;
  createdAt: string;
}

export interface FileEvent {
  id: string;
  roomId: string;
  path: string;
  op: "create" | "update" | "delete";
  additions: number;
  deletions: number;
  botId?: string;
  role?: RoleId;
  turn: number;
  createdAt: string;
}

export interface TaskItem {
  id: string;
  title: string;
  status: "todo" | "doing" | "done" | "blocked";
  role?: RoleId;
  updatedAt: string;
}

export interface ReviewItem {
  status: "pass" | "warn" | "fail";
  label: string;
  evidence: string;
}

export interface ReviewResult {
  verdict: "PASS" | "CONDITIONAL" | "FAIL";
  title: string;
  target?: string;
  items: ReviewItem[];
  request?: string;
  downgraded?: boolean;
  mechanical?: { label: string; ok: boolean; detail?: string }[];
}

export interface SteerInterpretation {
  target: string;
  scope: string;
  replaced: number;
  keepTurn: boolean;
}

export interface Room {
  id: string;
  title: string;
  goal: string;
  createdAt: string;
  rules: RoomRules;
  state: RoomState;
  stopReason?: StopReason;
  turn: number;
  costUsd: number;
  messages: Message[];
  artifacts: Artifact[];
  fileEvents: FileEvent[];
  tasks: TaskItem[];
  lastSpeaker?: RoleId;
  nextHint?: RoleId | null;
  consecutive: Partial<Record<RoleId, number>>;
  pendingMentions: RoleId[];
  reviewedPaths: string[];
  reviewAttempts: Record<string, number>;
  steerDirective?: string;
  stoppedCount: number;
  manualQueue: RoleId[];
}

export interface AppSettings {
  showDemoHints: boolean;
  defaultProvider: ProviderId;
}

export interface AppState {
  schema: 1;
  activeRoomId: string;
  bots: BotConfig[];
  rooms: Room[];
  settings: AppSettings;
  savedAt: string;
}

export type QuickActionId = "wrong_direction" | "too_long" | "skip_this" | "restart";

export interface BridgePromptInput {
  botName: string;
  roleName: string;
  rolePrompt: string;
  goal: string;
  recent: { speaker: string; body: string }[];
  request: string;
  source: string;
}
