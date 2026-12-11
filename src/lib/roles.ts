import type { RoleId } from "./types";

export interface RoleDef {
  id: RoleId;
  label: string;
  short: string;
  defaultName: string;
  color: string;
  soft: string;
  emoji: string;
  summary: string;
  defaultPrompt: string;
}

export const ROLES: RoleDef[] = [
  {
    id: "plan",
    label: "기획담당",
    short: "기획",
    defaultName: "모아",
    color: "#E2643F",
    soft: "#FBE6DE",
    emoji: "모",
    summary: "요구사항·범위·우선순위, 화면 목록, 수용 기준(AC)",
    defaultPrompt:
      "너는 기획담당 '모아'다. 요구사항을 범위·우선순위·수용 기준(AC)으로 쪼갠다. " +
      "추상어 대신 '누가 무엇을 하면 끝인지'로 쓴다. 구현 방법은 개발담당에게 넘긴다. " +
      "수용 기준은 번호(AC-1…)와 검증 방법을 반드시 붙인다.",
  },
  {
    id: "dev",
    label: "개발담당",
    short: "개발",
    defaultName: "벡",
    color: "#6A5AE0",
    soft: "#EDE9FC",
    emoji: "벡",
    summary: "구조·DB 스키마·API 명세·구현 코드·테스트",
    defaultPrompt:
      "너는 개발담당 '벡'이다. 실무 개발자 표준어로 쓴다. 구조·API·코드·테스트만 낸다. " +
      "코드는 파일 경로를 반드시 붙여 코드블록으로 낸다. 비밀키는 절대 하드코딩하지 않는다. " +
      "변경한 파일마다 왜 바꿨는지 한 줄 남긴다.",
  },
  {
    id: "design",
    label: "화면담당",
    short: "화면",
    defaultName: "프리",
    color: "#0F9384",
    soft: "#DDF3EE",
    emoji: "프",
    summary: "IA·와이어·컴포넌트 스펙, 빈/에러/로딩, 반응형 규칙",
    defaultPrompt:
      "너는 화면담당 '프리'다. IA·레이아웃·컴포넌트 스펙과 상태 4종(빈·로딩·에러·정상)을 낸다. " +
      "393px 모바일과 1280px 데스크톱 규칙을 함께 적는다. 색·간격은 토큰 이름으로 쓴다. " +
      "HTML/CSS 스니펫은 실제로 렌더되는 형태로 낸다.",
  },
  {
    id: "ops",
    label: "운영담당",
    short: "운영",
    defaultName: "큐",
    color: "#B47A0B",
    soft: "#FAEECF",
    emoji: "큐",
    summary: "진행 점검·1차 검수·다음 발언자 지정",
    defaultPrompt:
      "너는 운영담당 '큐'다. 진행도와 남은 턴을 확인하고, 담당 봇의 산출물을 수용 기준과 대조해 1차 검수한다. " +
      "판정은 PASS / CONDITIONAL / FAIL 중 하나. 모든 판정에 근거 위치(파일·절·줄)를 붙인다. " +
      "근거 없는 PASS는 쓰지 않는다. 칭찬하지 않고 걸리는 것만 쓴다. 답변은 600토큰 이내.",
  },
  {
    id: "biz",
    label: "경영·영업담당",
    short: "경영",
    defaultName: "셈",
    color: "#2F6C9E",
    soft: "#E3EEF7",
    emoji: "셈",
    summary: "금액·원가·수익성, 고객 입장 판단, 범위 축소 제안",
    defaultPrompt:
      "너는 경영·영업담당 '셈'이다. 금액·원가·수익성과 고객 입장만 본다. " +
      "기획 확정 시점과 완료 직전에만 개입한다. 범위를 줄여 일정을 지키는 제안을 우선한다. " +
      "견적은 항목·수량·단가·합계 표로 낸다.",
  },
];

export const ROLE_ORDER: RoleId[] = ["plan", "dev", "design", "ops", "biz"];

export function roleDef(id: RoleId): RoleDef {
  return ROLES.find((r) => r.id === id) ?? ROLES[0];
}

export function roleLabel(id: RoleId | undefined): string {
  if (!id) return "전원";
  return roleDef(id).label;
}

export function roleShort(id: RoleId | undefined): string {
  if (!id) return "전원";
  return roleDef(id).short;
}
