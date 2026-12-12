/**
 * MURI 실화면 검증(E2E)
 * - 데스크톱 1280×800 · 모바일 393×852
 * - 데모 모드로 목표 입력 → 봇 응답 → 1차 검수 → 중단 → 재지시 → 자료함/실시간 개발 탭
 * - 수동 브릿지(피클) 카드: 프롬프트 복사 · 답변 붙여넣기 → 봇 발언으로 기록
 * - 콘솔 오류 0, 가로 넘침 0
 *
 * 실행: npm run build && node scripts/e2e.mjs
 * (이미 서버가 있으면 MURI_BASE=http://127.0.0.1:3017 node scripts/e2e.mjs)
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const PORT = Number(process.env.MURI_PORT || 3017);
const BASE = process.env.MURI_BASE || `http://127.0.0.1:${PORT}`;
const SHOTS = "shots";
mkdirSync(SHOTS, { recursive: true });

const failures = [];
function assert(cond, message) {
  if (cond) {
    console.log(`  ✓ ${message}`);
  } else {
    failures.push(message);
    console.log(`  ✗ ${message}`);
  }
}

async function waitServer(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* 아직 안 떴다 */
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("서버가 뜨지 않았습니다: " + url);
}

let server = null;
if (!process.env.MURI_BASE) {
  console.log(`▶ next start :${PORT}`);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(PORT)], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (d) => process.stdout.write(`  [next] ${d}`));
  server.stderr.on("data", (d) => process.stderr.write(`  [next] ${d}`));
}
await waitServer(BASE);

const launchEnv = { ...process.env };
if (process.env.MURI_LIBS) launchEnv.LD_LIBRARY_PATH = process.env.MURI_LIBS;

const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-gpu"], env: launchEnv });

const consoleErrors = [];
function watch(page, tag) {
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(`[${tag}] ${m.text()}`);
  });
  page.on("pageerror", (e) => consoleErrors.push(`[${tag}] pageerror: ${e.message}`));
}

async function fresh(page) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-testid=composer-input]");
}

async function sendGoal(page, text) {
  const input = page.locator("[data-testid=composer-input]");
  await input.click();
  await input.fill(text);
  await page.locator("[data-testid=send-button]").click();
}

async function overflow(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    return Math.max(doc.scrollWidth, document.body.scrollWidth) - window.innerWidth;
  });
}

try {
  /* ------------------------------- 데스크톱 ------------------------------- */
  console.log("\n■ 데스크톱 1280×800");
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "ko-KR" });
  const page = await ctx.newPage();
  watch(page, "desk");
  await fresh(page);
  await page.screenshot({ path: `${SHOTS}/desk-01-first.png` });
  assert(await page.locator("text=한 줄 목표를 적으면 5역할이 움직입니다").isVisible(), "첫 화면: 빈 방 안내가 보인다");
  assert((await page.locator("[data-testid=review-card]").count()) === 0, "첫 화면: 검수 카드 없음");

  await sendGoal(page, "리뷰 요약 + 구매 흐름 정리");
  await page.waitForSelector("text=목표를 작업 3개와 수용 기준 6개로 쪼갰습니다", { timeout: 15000 });
  assert(true, "기획담당(모아)이 데모 답변을 냈다");
  await page.screenshot({ path: `${SHOTS}/desk-02-running.png` });

  await page.waitForSelector("[data-testid=review-card]", { timeout: 25000 });
  await page.waitForTimeout(350);
  const reviewText = await page.locator("[data-testid=review-card]").first().innerText();
  assert(reviewText.includes("조건부") || reviewText.includes("통과"), "운영담당 1차 검수 카드가 근거와 함께 떴다");
  assert(/근거/.test(reviewText), "검수 카드에 근거 위치가 보인다");
  await page.screenshot({ path: `${SHOTS}/desk-03-review.png` });

  // 실행 중 중단
  await page.locator("[data-testid=stop-header]").click();
  await page.waitForSelector("text=중단했습니다", { timeout: 8000 });
  assert(true, "헤더 [중단] → 즉시 멈추고 시스템 안내가 남는다");
  const badge = await page.locator("header").innerText();
  assert(badge.includes("일시정지"), "헤더 상태가 '일시정지'로 바뀐다");
  await page.screenshot({ path: `${SHOTS}/desk-04-stopped.png` });

  // 빠른 칩 재지시
  const turnBefore = Number((badge.match(/(\d+)\/12턴/) || [])[1] || 0);
  await page.locator("button", { hasText: "너무 김" }).first().click();
  await page.waitForSelector("[data-testid=steer-card]", { timeout: 8000 });
  const steerText = await page.locator("[data-testid=steer-card]").first().innerText();
  assert(steerText.includes("운영 해석"), "재지시가 '운영 해석' 카드로 기록된다");
  assert(steerText.includes("반영됨") || steerText.includes("대기"), "재지시 카드에 처리 상태가 보인다");
  await page.waitForTimeout(2500);
  const headerAfter = await page.locator("header").innerText();
  const turnAfter = Number((headerAfter.match(/(\d+)\/12턴/) || [])[1] || 0);
  assert(turnAfter >= turnBefore, `턴 카운터가 되돌아가지 않는다 (${turnBefore} → ${turnAfter})`);

  // 우측 탭
  await page.locator("[data-testid=tab-live]").click();
  assert(await page.locator("text=지금 작업 중").first().isVisible(), "실시간 개발: '지금 작업 중' 블록이 보인다");
  assert((await page.locator("text=파일 변경 로그").first().isVisible()) === true, "실시간 개발: 파일 변경 로그가 보인다");
  assert((await page.locator("iframe").count()) > 0, "실시간 개발: 샌드박스 미리보기 iframe이 있다");
  await page.locator("[data-testid=tab-vault]").click();
  const vaultCount = await page.locator("[data-testid=vault-item]").count();
  assert(vaultCount > 0, `자료함에 산출물이 쌓였다 (${vaultCount}건)`);
  await page.screenshot({ path: `${SHOTS}/desk-05-vault.png` });

  await page.locator("[data-testid=vault-item]").first().click();
  await page.waitForSelector("[data-testid=artifact-download]", { timeout: 5000 });
  assert(true, "자료함 카드 → 상세 모달 + 다운로드 버튼");
  await page.screenshot({ path: `${SHOTS}/desk-06-artifact.png` });
  await page.locator("button[aria-label=닫기]").first().click();

  await page.locator("[data-testid=tab-board]").click();
  const boardText = await page.locator("text=중재 타임라인").first().isVisible();
  assert(boardText, "작업 보드 탭: 작업 + 중재 타임라인");

  // 수동 브릿지 (피클)
  await page.locator("[data-testid=open-settings]").click();
  await page.waitForSelector("[data-testid=bot-tab-biz]", { timeout: 5000 });
  await page.locator("[data-testid=bot-tab-biz]").click();
  await page.locator("[data-testid=choose-manual-bridge]").click();
  await page.screenshot({ path: `${SHOTS}/desk-07-settings.png` });
  await page.locator("[data-testid=bot-save]").click();
  await page.waitForTimeout(300);

  // 실행 중이면 먼저 멈춘다(멈춘 상태에서 보낸 문장은 새 지시로 들어간다)
  if (await page.locator("[data-testid=stop-header]").isEnabled()) {
    await page.locator("[data-testid=stop-header]").click();
    await page.waitForTimeout(500);
  }
  await sendGoal(page, "@셈 견적이랑 범위 줄이는 안 봐줘");
  await page.waitForSelector("[data-testid=manual-bridge-card]", { timeout: 10000 });
  const bridgeText = await page.locator("[data-testid=manual-bridge-card]").innerText();
  assert(bridgeText.includes("수동 입력 대기"), "수동 브릿지 카드가 뜨고 자동 호출을 멈춘다");
  assert(bridgeText.includes("질문 프롬프트 복사"), "카드에 [질문 프롬프트 복사] 버튼이 있다");
  const inputFont = await page
    .locator("[data-testid=manual-answer-input]")
    .evaluate((el) => getComputedStyle(el).fontSize);
  assert(inputFont === "16px", `붙여넣기 입력칸 글자가 16px (${inputFont})`);
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${SHOTS}/desk-08-manual-bridge.png` });

  await page
    .locator("[data-testid=manual-answer-input]")
    .fill("피클 답변: 범위를 줄이면 2,200,000원, 지금 범위면 2,600,000원입니다.");
  await page.locator("[data-testid=manual-submit]").click();
  await page.waitForSelector("text=피클 기록", { timeout: 10000 });
  assert(true, "붙여넣은 답이 '피클 기록' 말풍선으로 남았다");
  await page.waitForTimeout(1800);
  const afterBridge = await page.locator("header").innerText();
  assert(!afterBridge.includes("수동 입력 대기"), "답을 전달하면 대기에서 풀리고 다음 봇으로 넘어간다");
  await page.screenshot({ path: `${SHOTS}/desk-09-after-bridge.png` });

  /* ------------------------------ 역할 커스터마이징 ------------------------------ */
  console.log("\n■ 역할 추가·수정·삭제·초기화");
  await page.locator("[data-testid=open-role-manager-head]").click();
  await page.waitForSelector("text=역할 관리", { timeout: 5000 });
  const roleRows0 = await page.locator("[data-testid^=role-row-]").count();
  assert(roleRows0 === 5, `기본 역할 5개가 역할 관리에 보인다 (${roleRows0})`);
  await page.screenshot({ path: `${SHOTS}/desk-10-roles.png` });

  await page.locator("[data-testid=role-add]").click();
  await page.waitForTimeout(250);
  const roleRows1 = await page.locator("[data-testid^=role-row-]").count();
  assert(roleRows1 === 6, `[+ 역할 추가]로 6개가 된다 (${roleRows1})`);

  const labelInput = page.locator("[data-testid^=role-label-]").first();
  await labelInput.fill("데이터담당");
  await page.locator("[data-testid^=role-short-]").first().fill("데이터");
  await page.locator("[data-testid^=role-name-]").first().fill("다나");
  await page.locator("[data-testid^=role-emoji-]").first().fill("다");
  await page.locator("[data-testid^=role-summary-]").first().fill("지표 정의·집계 쿼리·대시보드 수치 검증");
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${SHOTS}/desk-11-role-edited.png` });

  await page.locator("[data-testid=role-close]").click();
  const headerRoles = await page.locator("header").innerText();
  assert(headerRoles.includes("6역할"), "헤더 역할 수가 6으로 바뀐다");
  assert((await page.locator("button", { hasText: "@다나" }).count()) > 0, "지목 칩에 새 봇 @다나가 생긴다");

  // 새 역할이 실제 대화에서 자기 차례에 답한다 (턴이 남은 새 방에서 확인)
  await page.locator("[data-testid=new-room]").click();
  await page.waitForSelector("#room-title", { timeout: 5000 });
  await page.locator("#room-title").fill("역할 테스트 방");
  await page.locator("#room-goal").fill("지표 정리");
  await page.locator("[data-testid=create-room-submit]").click();
  await page.waitForTimeout(400);

  await sendGoal(page, "@다나 지표 정리도 같이 봐줘");
  await page.waitForSelector("text=데이터담당 자리에서 볼 것만 적었습니다", { timeout: 15000 });
  assert(true, "새 역할(데이터담당)이 채팅에서 자기 차례에 답한다");
  await page.screenshot({ path: `${SHOTS}/desk-11b-role-in-chat.png` });
  if (await page.locator("[data-testid=stop-header]").isEnabled()) {
    await page.locator("[data-testid=stop-header]").click();
    await page.waitForTimeout(400);
  }

  await page.locator("[data-testid=open-role-manager-head]").click();
  const addedRow = page.locator("[data-testid^=role-row-]", { hasText: "데이터담당" }).first();
  await addedRow.locator("button", { hasText: "고치기" }).click();
  await addedRow.locator("[data-testid^=role-delete-]").click();
  await addedRow.locator("[data-testid^=role-delete-confirm-]").click();
  await page.waitForTimeout(250);
  assert((await page.locator("[data-testid^=role-row-]").count()) === 5, "역할을 빼면 5개로 돌아온다");

  await page.locator("[data-testid=role-add]").click();
  await page.waitForTimeout(200);
  await page.locator("[data-testid=role-reset]").click();
  await page.locator("[data-testid=role-reset-confirm]").click();
  await page.waitForTimeout(250);
  assert((await page.locator("[data-testid^=role-row-]").count()) === 5, "기본 5역할로 초기화된다");
  await page.screenshot({ path: `${SHOTS}/desk-12-role-reset.png` });
  await page.locator("[data-testid=role-close]").click();
  await page.waitForTimeout(200);
  const headerAfterReset = await page.locator("header").innerText();
  assert(headerAfterReset.includes("5역할"), "초기화 뒤 헤더가 5역할로 돌아온다");

  const deskOverflow = await overflow(page);
  assert(deskOverflow <= 1, `데스크톱 가로 넘침 없음 (${deskOverflow}px)`);

  /* -------------------------------- 모바일 -------------------------------- */
  console.log("\n■ 모바일 393×852");
  const mctx = await browser.newContext({
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: "ko-KR",
  });
  const m = await mctx.newPage();
  watch(m, "mobile");
  await fresh(m);
  assert(await m.locator("[data-testid=seg-chat]").isVisible(), "상단 [채팅][실시간 개발][자료함] 세그먼트");
  await m.screenshot({ path: `${SHOTS}/mob-01-first.png` });

  const inputFontM = await m.locator("[data-testid=composer-input]").evaluate((el) => getComputedStyle(el).fontSize);
  assert(inputFontM === "16px", `iOS 입력칸 16px 이상 (${inputFontM})`);

  await sendGoal(m, "동네 독서모임 신청 페이지 만들어줘");
  await m.waitForSelector("text=목표를 작업 3개와 수용 기준 6개로 쪼갰습니다", { timeout: 15000 });
  await m.screenshot({ path: `${SHOTS}/mob-02-running.png` });
  assert(true, "모바일에서도 봇이 답한다");

  await m.waitForSelector("[data-testid=review-card]", { timeout: 25000 });
  assert(true, "모바일에서 1차 검수 카드가 보인다");
  await m.screenshot({ path: `${SHOTS}/mob-02b-review.png` });

  await m.locator("[data-testid=stop-and-speak]").click();
  await m.waitForSelector("text=중단했습니다", { timeout: 8000 });
  assert(true, "하단 [중단하고 말하기]가 동작한다");

  await m.locator("[data-testid=seg-live]").click();
  await m.waitForTimeout(400);
  assert(await m.locator("text=지금 작업 중").first().isVisible(), "모바일 실시간 개발 탭");
  await m.screenshot({ path: `${SHOTS}/mob-03-live.png` });

  await m.locator("[data-testid=seg-vault]").click();
  await m.waitForTimeout(400);
  const mVault = await m.locator("[data-testid=vault-item]").count();
  assert(mVault > 0, `모바일 자료함에 산출물 (${mVault}건)`);
  await m.screenshot({ path: `${SHOTS}/mob-04-vault.png` });

  await m.locator("[data-testid=seg-chat]").click();
  await m.waitForTimeout(300);

  // 역할 관리 (모바일 드로어)
  await m.locator("[data-testid=open-drawer]").click();
  await m.locator("[data-testid=open-role-manager-sidebar]").last().click();
  await m.waitForSelector("text=역할 관리", { timeout: 5000 });
  await m.waitForTimeout(300);
  const mRoleRows = await m.locator("[data-testid^=role-row-]").count();
  assert(mRoleRows === 5, `모바일 역할 관리에 역할 5개 (${mRoleRows})`);
  const mRoleOverflow = await overflow(m);
  assert(mRoleOverflow <= 1, `모바일 역할 관리 가로 넘침 없음 (${mRoleOverflow}px)`);
  await m.screenshot({ path: `${SHOTS}/mob-06-roles.png` });
  await m.locator("[data-testid=role-close]").click();
  await m.waitForTimeout(250);

  const mobOverflow = await overflow(m);
  assert(mobOverflow <= 1, `모바일 393 가로 넘침 없음 (${mobOverflow}px)`);
  await m.screenshot({ path: `${SHOTS}/mob-05-chat.png`, fullPage: false });

  /* ------------------------------- 콘솔 오류 ------------------------------- */
  console.log("\n■ 콘솔");
  const realErrors = consoleErrors.filter(
    (e) => !/favicon|Download the React DevTools|net::ERR_ABORTED/.test(e) && !e.includes("hydration"),
  );
  assert(realErrors.length === 0, realErrors.length ? `콘솔 오류 ${realErrors.length}건` : "콘솔 오류 0건");
  if (realErrors.length) realErrors.slice(0, 8).forEach((e) => console.log("   ", e.slice(0, 200)));
} catch (error) {
  failures.push(`예외: ${error.message}`);
  console.error("\n예외:", error);
} finally {
  await browser.close();
  if (server) server.kill("SIGTERM");
}

console.log(`\n결과: ${failures.length === 0 ? "전부 통과" : `${failures.length}건 실패`}`);
if (failures.length) {
  failures.forEach((f) => console.log(" -", f));
  process.exit(1);
}
