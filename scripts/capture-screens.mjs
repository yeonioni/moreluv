// 발표용 화면 캡처 — docs/screens/ 에 기능 번호를 앞에 붙여 저장한다.
//
// 준비
//   1) 로컬 Supabase + 마이그레이션(00130, 00138) 적용, .env.local 이 로컬을 가리키게
//   2) MLV_DEMO=1 npx vitest run demo-scenes   → .demo-orders.json 생성
//   3) npm run dev
// 실행
//   STAFF_PASSWORD=... node scripts/capture-screens.mjs
//   (선택) BASE_URL=http://localhost:3000  STAFF_NAME=최유림
//   (선택) FIT_PHOTO=/절대/경로/강아지.jpg  — OPENAI_API_KEY 가 있는 서버에서만 1-3 을 찍는다
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "docs/screens");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const STAFF_NAME = process.env.STAFF_NAME ?? "데모";
const STAFF_PASSWORD = process.env.STAFF_PASSWORD;
const FIT_PHOTO = process.env.FIT_PHOTO;

if (!STAFF_PASSWORD) throw new Error("STAFF_PASSWORD 환경변수가 필요합니다.");
const demoFile = path.join(root, ".demo-orders.json");
if (!existsSync(demoFile)) throw new Error(".demo-orders.json 이 없습니다. 먼저 MLV_DEMO=1 npx vitest run demo-scenes 를 실행하세요.");
const demo = JSON.parse(readFileSync(demoFile, "utf8"));
mkdirSync(OUT, { recursive: true });

const saved = [];
const skipped = [];
const shot = async (page, name, opts = {}) => {
  const file = path.join(OUT, name);
  // Next 개발 모드 표시(N 배지)는 캡처에서 숨김
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(400); // 폰트·전환 애니메이션
  await page.screenshot({ path: file, ...opts });
  saved.push(name);
};
/** 섹션 제목(h2)으로 찾아 화면 위쪽에 맞춘 뒤 뷰포트를 찍는다 */
const atSection = async (page, title) => {
  const s = page.locator("section", { has: page.locator("h2", { hasText: title }) }).first();
  await s.waitFor({ timeout: 15_000 });
  await s.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 24 }));
  return s;
};

// 채널: playwright 번들 브라우저가 없으면 설치된 Chrome 사용
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
try {
  // ── 1-1 보호자 마법사 (모바일 390×844) ─────────────────────
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/m/${demo.link.token}`);
    await page.getByRole("button", { name: "시작할게요" }).click();
    const boxes = page.getByRole("checkbox");
    await boxes.first().waitFor();
    for (let i = 0; i < 2; i++) await boxes.nth(i).click();
    await shot(page, "1-1_checklist.png");
    const n = await boxes.count();
    for (let i = 2; i < n; i++) await boxes.nth(i).click();
    await page.getByRole("button", { name: "모두 확인했어요" }).click();
    const weight = page.locator('input[inputmode="decimal"], input[type="number"]').first();
    if (!(await weight.inputValue())) await weight.fill("3.4");
    await page.getByRole("button", { name: "다음", exact: true }).click();
    await page.waitForTimeout(800);
    await shot(page, "1-1_part.png");
    // 다음 부위(가슴둘레) — 포메라니안 견종 팁이 보이는 화면
    await page.locator('input[type="number"]').first().fill("24");
    await page.getByRole("button", { name: "다음 부위" }).click();
    await page.waitForTimeout(800);
    await shot(page, "1-1_part-breed-tip.png");
    await ctx.close();
  }

  // ── 작업자 화면 (1440×900) ─────────────────────────────────
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator('input[name="name"]').fill(STAFF_NAME);
  await page.locator('input[name="password"]').fill(STAFF_PASSWORD);
  await page.getByRole("button", { name: /로그인/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 15_000 });

  // 1-2 검증 결과 (목을 잘못 잰 푸들) + 대시보드 지표
  await page.goto(`${BASE}/orders/${demo.poodle.id}`);
  await atSection(page, "치수 검증");
  await shot(page, "1-2_validation.png");
  await page.goto(`${BASE}/orders`);
  await shot(page, "1-2_dashboard-blocked.png");

  // 2-1 치수 자동 계산 (수컷 비숑 장모 + 비신축)
  await page.goto(`${BASE}/orders/${demo.bichon.id}`);
  await atSection(page, "치수 자동 계산");
  await shot(page, "2-1_sizing-panel.png");

  // 2-2 보정 규칙 관리 + 주문에 적용된 보정 칩
  await page.goto(`${BASE}/settings/adjust`);
  await shot(page, "2-2_adjust-rules.png");
  await page.goto(`${BASE}/orders/${demo.bichon.id}`);
  await atSection(page, "패턴");
  await shot(page, "2-2_order-applied.png");

  // 2-3 보정 전/후 겹쳐 보기 + PDF 미리보기
  await page.getByRole("tab", { name: "보정 전/후" }).click();
  await page.waitForTimeout(1200);
  await atSection(page, "패턴");
  await shot(page, "2-3_overlay.png");
  const pdf = await page.request.get(`${BASE}/api/pdf?ids=${demo.bichon.id}&format=a4&record=0`);
  if (pdf.ok()) {
    const pdfFile = path.join(OUT, "2-3_pattern-a4.pdf");
    writeFileSync(pdfFile, await pdf.body());
    saved.push("2-3_pattern-a4.pdf");
    if (process.platform === "darwin") {
      // macOS 기본 sips 로 첫 장을 PNG 로 (머리글의 '적용된 보정' 줄 확인용) → 투명 배경을 흰색으로
      const raw = path.join(OUT, ".pdf-preview-raw.png");
      execFileSync("sips", ["-s", "format", "png", "-Z", "2400", pdfFile, "--out", raw], { stdio: "ignore" });
      await sharp(raw).flatten({ background: "#ffffff" }).toFile(path.join(OUT, "2-3_pdf-preview.png"));
      rmSync(raw);
      saved.push("2-3_pdf-preview.png");
    }
  } else skipped.push(`2-3 PDF (${pdf.status()})`);

  // 1-3 가상 피팅 — 서버에 OPENAI_API_KEY 가 없으면 패널이 숨겨져 건너뜀
  await page.goto(`${BASE}/orders/${demo.bichon.id}`);
  const fit = page.locator("section", { has: page.locator("h2", { hasText: "가상 피팅 미리보기" }) }).first();
  if (!(await fit.count())) {
    skipped.push("1-3 가상 피팅 (서버에 OPENAI_API_KEY 없음 — 패널 숨김)");
  } else {
    await fit.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 24 }));
    if (FIT_PHOTO) {
      await fit.locator('input[type="file"]').setInputFiles(FIT_PHOTO);
      const btn = fit.getByRole("button", { name: /미리보기 만들기/ });
      if (await btn.isEnabled()) {
        await btn.click();
        await fit.getByText("만드는 중").waitFor({ state: "detached", timeout: 200_000 }).catch(() => {});
      }
      await page.reload();
    }
    // 결과 목록(원본·AI 미리보기)이 화면 위에 오도록 맞추고, 이미지가 다 뜰 때까지 기다린다
    const panel = page.locator("section", { has: page.locator("h2", { hasText: "가상 피팅 미리보기" }) }).first();
    await panel.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 24 }));
    await page.waitForFunction(
      (el) => [...el.querySelectorAll("img")].every((i) => i.complete && i.naturalWidth > 0),
      await panel.elementHandle(),
      { timeout: 30_000 },
    ).catch(() => {});
    await shot(page, "1-3_fitting.png");
  }
  await ctx.close();
} finally {
  await browser.close();
}

console.log(`저장 (${OUT}):\n  ${saved.join("\n  ")}`);
if (skipped.length) console.log(`건너뜀:\n  ${skipped.join("\n  ")}`);
