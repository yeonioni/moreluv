// F5 재단용 실척 PDF. 패턴 프리미티브(cm)를 1:1(1cm = 10mm)로 그린다.
// 형식: A4 분할(조립 안내 1p + 겹침·맞춤선) / A1·A0 1장 / 플로터 롤.
import fontkit from "@pdf-lib/fontkit";
import {
  clip,
  degrees,
  endPath,
  LineCapStyle,
  PDFDocument,
  PDFFont,
  PDFPage,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  type RGB,
} from "pdf-lib";
import { STYLE, type Prim } from "../pattern/render";

import type { PdfFormat } from "./labels";
export * from "./labels";

export type Sheet = { prims: Prim[]; width: number; height: number }; // cm

const MM = 72 / 25.4; // 1mm → pt
const PAGE: Record<"a4" | "a1" | "a0", [number, number]> = { a4: [210, 297], a1: [594, 841], a0: [841, 1189] };

const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const INK = hex("#454243");
const MUTED = hex("#8A8586");
const LIGHT = hex("#B9B4B5");

type Ctx = { page: PDFPage; font: PDFFont; pageH: number /* pt */ };

/** 프리미티브를 페이지에 그림. ox/oy = 도면 좌표(mm) 원점이 놓일 페이지 위치(mm, 왼쪽 위 기준), k = 배율 */
function drawPrims(ctx: Ctx, prims: Prim[], ox: number, oy: number, k = 1) {
  const { page, font, pageH } = ctx;
  const X = (cm: number) => (ox + cm * 10 * k) * MM;
  const Y = (cm: number) => (oy + cm * 10 * k) * MM; // y-down (pt)
  for (const p of prims) {
    if (p.t === "path") {
      const s = STYLE[p.style];
      const d =
        p.pts.map((q, i) => `${i ? "L" : "M"}${X(q.x).toFixed(2)} ${Y(q.y).toFixed(2)}`).join(" ") + (p.close ? " Z" : "");
      page.drawSvgPath(d, {
        x: 0,
        y: pageH,
        borderColor: hex(s.color),
        borderWidth: Math.max(s.width * MM * Math.sqrt(k), 0.3),
        borderDashArray: s.dash?.map((v) => v * MM * k),
        borderLineCap: LineCapStyle.Round,
      });
    } else {
      const size = p.size * 10 * k * MM;
      if (size < 2) continue; // 축소 미리보기에서 너무 작은 글자는 생략
      const w = font.widthOfTextAtSize(p.text, size);
      const shift = p.anchor === "middle" ? w / 2 : p.anchor === "end" ? w : 0;
      const th = ((p.rotate ?? 0) * Math.PI) / 180; // y-down 기준 시계방향
      const x = X(p.x) - Math.cos(th) * shift;
      const yDown = Y(p.y) - Math.sin(th) * shift;
      page.drawText(p.text, {
        x,
        y: pageH - yDown,
        size,
        font,
        color: p.muted ? MUTED : INK,
        rotate: degrees(-(p.rotate ?? 0)),
      });
    }
  }
}

function text(ctx: Ctx, s: string, xMm: number, yMm: number, sizePt: number, color = INK) {
  ctx.page.drawText(s, { x: xMm * MM, y: ctx.pageH - yMm * MM, size: sizePt, font: ctx.font, color });
}

function clipTo(page: PDFPage, pageHmm: number, x: number, y: number, w: number, h: number) {
  page.pushOperators(pushGraphicsState(), rectangle(x * MM, (pageHmm - y - h) * MM, w * MM, h * MM), clip(), endPath());
}

async function newDoc(fontBytes: Uint8Array, title: string) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  // subset: true 는 @pdf-lib/fontkit 버그로 한글·숫자 글리프가 누락됨 → 전체 임베드
  const font = await doc.embedFont(fontBytes, { subset: false });
  doc.setTitle(title);
  doc.setCreator("more luv 패턴 스튜디오");
  return { doc, font };
}

export type PdfOptions = {
  format: PdfFormat;
  fontBytes: Uint8Array;
  title?: string;
  rollWidthMm?: number; // 플로터 롤 폭 (기본 914)
  marginMm?: number;
  overlapMm?: number; // A4 겹침 (기본 10)
};

export async function renderPdf(sheet: Sheet, opts: PdfOptions): Promise<Uint8Array> {
  const title = opts.title ?? "재단용 패턴";
  const { doc, font } = await newDoc(opts.fontBytes, title);
  const W = sheet.width * 10; // mm
  const H = sheet.height * 10;
  const m = opts.marginMm ?? 10;

  if (opts.format === "a1" || opts.format === "a0") {
    let [pw, ph] = PAGE[opts.format];
    // 도면 방향에 맞춰 가로/세로
    if (W > H !== pw > ph) [pw, ph] = [ph, pw];
    if (W + 2 * m > pw || H + 2 * m > ph) {
      throw new Error(`도면(${Math.ceil(W)}×${Math.ceil(H)}mm)이 ${opts.format.toUpperCase()}보다 큽니다. A4 분할 또는 플로터를 사용하세요.`);
    }
    const page = doc.addPage([pw * MM, ph * MM]);
    const ctx = { page, font, pageH: ph * MM };
    drawPrims(ctx, sheet.prims, m, m);
    text(ctx, `${title} · ${opts.format.toUpperCase()} 1:1 실척 — 인쇄 시 '실제 크기(100%)'`, m, ph - 4, 9, MUTED);
    return doc.save();
  }

  if (opts.format === "roll") {
    const rw = opts.rollWidthMm ?? 914;
    if (W + 2 * m > rw) throw new Error(`도면 폭(${Math.ceil(W)}mm)이 롤 폭(${rw}mm)보다 큽니다.`);
    const ph = H + 2 * m + 8;
    const page = doc.addPage([rw * MM, ph * MM]);
    const ctx = { page, font, pageH: ph * MM };
    drawPrims(ctx, sheet.prims, m, m);
    text(ctx, `${title} · 플로터 롤 ${rw}mm · 1:1 실척`, m, ph - 4, 9, MUTED);
    return doc.save();
  }

  // ── A4 분할 ──
  const ov = opts.overlapMm ?? 10;
  // 세로/가로 중 장수가 적은 방향 선택
  const grid = (pw: number, ph: number) => {
    const cw = pw - 2 * m; // 페이지당 도면 영역
    const ch = ph - 2 * m - 6; // 아래 6mm 는 페이지 정보
    const cols = Math.max(1, Math.ceil((W - ov) / (cw - ov)));
    const rows = Math.max(1, Math.ceil((H - ov) / (ch - ov)));
    return { pw, ph, cw, ch, cols, rows, n: cols * rows };
  };
  const g0 = grid(...PAGE.a4);
  const g1 = grid(PAGE.a4[1], PAGE.a4[0]);
  const { pw, ph, cw, ch, cols, rows } = g1.n < g0.n ? g1 : g0;
  const label = (r: number, c: number) => `${String.fromCharCode(65 + r)}${c + 1}`;

  // 1p: 조립 안내도 (항상 A4 세로)
  {
    const [pw, ph] = PAGE.a4;
    const page = doc.addPage([pw * MM, ph * MM]);
    const ctx = { page, font, pageH: ph * MM };
    text(ctx, "재단용 패턴 — A4 분할 인쇄 조립 안내", m, m + 6, 15);
    const lines = [
      `${title}  ·  전체 ${Math.ceil(W)}×${Math.ceil(H)}mm  ·  ${rows}행 × ${cols}열 = ${rows * cols}장 (이 안내 페이지 제외)`,
      "1. 프린터 설정에서 반드시 '실제 크기(100%)'로 인쇄하세요. ('페이지에 맞춤' 금지)",
      "2. A1 페이지의 10cm 사각형을 자로 재서 정확히 10cm인지 확인하세요.",
      `3. 각 장의 오른쪽·아래 점선(겹침선)에 다음 장의 테두리를 맞춰 붙입니다. 겹침 폭 ${ov}mm.`,
      "4. 아래 안내도의 순서(A1 → A2 … → B1 …)대로 붙인 뒤, 굵은 재단선을 따라 자르세요.",
    ];
    lines.forEach((l, i) => text(ctx, l, m, m + 16 + i * 6, 9.5, i === 0 ? MUTED : INK));
    // 축소 도면 + 격자
    const top = m + 50;
    const availW = pw - 2 * m;
    const availH = ph - top - m;
    const k = Math.min(availW / W, availH / H);
    const ox = m + (availW - W * k) / 2;
    drawPrims(ctx, sheet.prims, ox, top, k);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = ox + c * (cw - ov) * k;
        const y = top + r * (ch - ov) * k;
        const w = Math.min(cw, W - c * (cw - ov)) * k;
        const h = Math.min(ch, H - r * (ch - ov)) * k;
        page.drawRectangle({ x: x * MM, y: (ph - y - h) * MM, width: w * MM, height: h * MM, borderColor: hex("#A24D6B"), borderWidth: 0.8, opacity: 0 });
        text(ctx, label(r, c), x + 1.5, y + 5, 10, hex("#A24D6B"));
      }
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const page = doc.addPage([pw * MM, ph * MM]);
      const ctx = { page, font, pageH: ph * MM };
      const sx = c * (cw - ov); // 이 페이지가 보여주는 도면 영역 시작 (mm)
      const sy = r * (ch - ov);
      clipTo(page, ph, m, m, cw, ch);
      drawPrims(ctx, sheet.prims, m - sx, m - sy);
      page.pushOperators(popGraphicsState());
      // 테두리 (맞춤 기준선)
      page.drawRectangle({ x: m * MM, y: (ph - m - ch) * MM, width: cw * MM, height: ch * MM, borderColor: LIGHT, borderWidth: 0.5, opacity: 0 });
      // 겹침선: 다음 장의 테두리를 여기에 맞춤
      if (c < cols - 1) {
        const x = (m + cw - ov) * MM;
        page.drawLine({ start: { x, y: (ph - m) * MM }, end: { x, y: (ph - m - ch) * MM }, color: hex("#A24D6B"), thickness: 0.6, dashArray: [4, 3] });
        text(ctx, `→ ${label(r, c + 1)}`, m + cw - ov + 1, m - 2, 8, hex("#A24D6B"));
      }
      if (r < rows - 1) {
        const y = (ph - m - ch + ov) * MM;
        page.drawLine({ start: { x: m * MM, y }, end: { x: (m + cw) * MM, y }, color: hex("#A24D6B"), thickness: 0.6, dashArray: [4, 3] });
        text(ctx, `↓ ${label(r + 1, c)}`, m + 1, m + ch - ov + 4, 8, hex("#A24D6B"));
      }
      // 맞춤 십자 (모서리)
      for (const [x, y] of [
        [m, m],
        [m + cw, m],
        [m, m + ch],
        [m + cw, m + ch],
      ]) {
        page.drawLine({ start: { x: (x - 4) * MM, y: (ph - y) * MM }, end: { x: (x + 4) * MM, y: (ph - y) * MM }, color: INK, thickness: 0.4 });
        page.drawLine({ start: { x: x * MM, y: (ph - y - 4) * MM }, end: { x: x * MM, y: (ph - y + 4) * MM }, color: INK, thickness: 0.4 });
      }
      text(ctx, `${label(r, c)}  (${r + 1}행 ${c + 1}열 / ${rows}×${cols})  ·  ${title}  ·  실제 크기(100%) 인쇄`, m, ph - m + 1, 8, MUTED);
    }
  }
  return doc.save();
}
