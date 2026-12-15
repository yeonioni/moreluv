// 패턴 조각 → 도면 프리미티브(경로·글자). SVG 미리보기와 PDF 가 같은 프리미티브를 쓴다 → 화면 = 출력물.
import {
  add,
  bbox,
  flatten,
  mul,
  offsetOutline,
  pathD,
  pointAtLength,
  polylineLength,
  pt,
  sub,
  type BBox,
  type Pt,
} from "./geom";
import { EDGE_LABEL, type EdgeKind, type PieceDef, type TshirtDraft } from "./tshirt";

export type SeamConfig = Record<Exclude<EdgeKind, "fold">, number>;
export const DEFAULT_SEAMS: SeamConfig = { neck: 1, shoulder: 1, armhole: 1, side: 1, hem: 1 };

export type Style = "cut" | "finish" | "fold" | "guide" | "grain" | "notch" | "box" | "before";
export type Prim =
  | { t: "path"; d: string; style: Style; close?: boolean; pts: Pt[] }
  | {
      t: "text";
      x: number;
      y: number;
      text: string;
      size: number; // cm (글자 높이)
      anchor?: "start" | "middle" | "end";
      bold?: boolean;
      rotate?: number; // 도, 시계 방향
      muted?: boolean;
    };

// 선 스타일 (mm 굵기, mm 점선) — 인쇄 시 컬러 의존 없이 굵기·점선으로 구분
export const STYLE: Record<Style, { width: number; color: string; dash?: number[] }> = {
  cut: { width: 0.5, color: "#454243" }, // 재단선 (시접 포함 외곽) — 이 선을 따라 자름
  finish: { width: 0.25, color: "#454243", dash: [2.5, 1.2] }, // 완성선 (봉제선)
  fold: { width: 0.6, color: "#454243", dash: [6, 1.5, 1, 1.5] }, // 골선 (일점쇄선)
  guide: { width: 0.15, color: "#B9B4B5" },
  grain: { width: 0.35, color: "#454243" },
  notch: { width: 0.5, color: "#454243" },
  box: { width: 0.35, color: "#454243" },
  before: { width: 0.35, color: "#A9A4A5", dash: [1.6, 1.0] }, // 보정 전 외곽선 (겹쳐 보기, 회색 점선)
};

export type SheetMeta = {
  orderNo?: string;
  petName?: string;
  breed?: string;
  design?: string;
  sizeNote?: string; // 예: "목 30 · 가슴 42 · 등 37 (가까운 기성: 2XL)"
  adjustNote?: string; // 예: "적용된 보정: 수컷 · 배판 밑단 −2cm / 장모 · 가슴 +1cm"
  ruleVersion?: string;
};

export type Placed = { prims: Prim[]; box: BBox };

function translate(prims: Prim[], d: Pt): Prim[] {
  return prims.map((p) => {
    if (p.t === "text") return { ...p, x: p.x + d.x, y: p.y + d.y };
    const pts = p.pts.map((q) => add(q, d));
    return { ...p, pts, d: pathD(pts, p.close) };
  });
}

const path = (pts: Pt[], style: Style, close = false): Prim => ({ t: "path", pts, d: pathD(pts, close), style, close });

/** 조각 1개의 프리미티브 (조각 자체 좌표계) */
export function renderPiece(piece: PieceDef, seams: SeamConfig, meta: SheetMeta, showDims = false): Placed {
  const prims: Prim[] = [];
  let cur = piece.start;
  const edges = piece.edges.map((e) => {
    const pts = flatten(cur, e.segs);
    cur = pts[pts.length - 1];
    return { kind: e.kind, pts, d: e.kind === "fold" ? 0 : seams[e.kind] };
  });
  const finish = edges.flatMap((e) => e.pts.slice(0, -1));
  const cut = offsetOutline(edges);

  prims.push(path(cut, "cut", true));
  // 완성선: 골선 변은 재단선과 겹치므로 골선 스타일로 별도 표시
  for (const e of edges) {
    if (e.kind === "fold") prims.push(path(e.pts, "fold"));
    else if (e.d > 0) prims.push(path(e.pts, "finish"));
  }

  // 골선 라벨
  const fold = edges.find((e) => e.kind === "fold");
  if (fold) {
    const L = polylineLength(fold.pts);
    const { p, dir } = pointAtLength(fold.pts, L / 2);
    const ang = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
    // 글자가 거꾸로 서지 않게
    const rot = ang > 90 || ang < -90 ? ang + 180 : ang;
    const inward = piece.key === "back" ? 0.6 : -0.6;
    prims.push({ t: "text", x: p.x + inward, y: p.y, text: "골선 — 원단을 접어 이 선을 접힌 쪽에 맞춤", size: 0.38, anchor: "middle", rotate: rot, bold: true });
  }

  // 식서(결) 방향 화살표
  const [g0, g1] = piece.grain;
  const ah = 0.6;
  prims.push(path([g0, g1], "grain"));
  prims.push(path([pt(g0.x - ah * 0.5, g0.y + ah), g0, pt(g0.x + ah * 0.5, g0.y + ah)], "grain"));
  prims.push(path([pt(g1.x - ah * 0.5, g1.y - ah), g1, pt(g1.x + ah * 0.5, g1.y - ah)], "grain"));
  prims.push({ t: "text", x: g0.x - 0.35, y: (g0.y + g1.y) / 2, text: "식서 (원단 결 방향)", size: 0.35, anchor: "middle", rotate: -90 });

  // 맞춤점(노치): 완성선 위 점에서 바깥 법선으로 시접 끝까지
  const poly = finish;
  for (const n of piece.notches) {
    let bi = 0;
    let bd = Infinity;
    poly.forEach((q, i) => {
      const d = Math.hypot(q.x - n.x, q.y - n.y);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    const a = poly[(bi - 1 + poly.length) % poly.length];
    const b = poly[(bi + 1) % poly.length];
    const t = sub(b, a);
    let nn = { x: t.y, y: -t.x };
    const l = Math.hypot(nn.x, nn.y) || 1;
    nn = mul(nn, 1 / l);
    // 바깥쪽 판정: 중심에서 멀어지는 방향
    const cb = bbox(poly);
    const c = pt((cb.minX + cb.maxX) / 2, (cb.minY + cb.maxY) / 2);
    if ((n.x - c.x) * nn.x + (n.y - c.y) * nn.y < 0) nn = mul(nn, -1);
    // 모서리 노치는 두 변의 이등분 방향이 애매하므로 짧게 0.8cm
    prims.push(path([n, add(n, mul(nn, 0.8))], "notch"));
  }

  // 조각 라벨
  const la = piece.labelAt;
  const lines: [string, number, boolean][] = [
    [piece.name, 0.9, true],
    [piece.cut, 0.5, true],
    [[meta.petName, meta.breed].filter(Boolean).join(" · "), 0.42, false],
    [[meta.orderNo && `주문 ${meta.orderNo}`, meta.design].filter(Boolean).join(" · "), 0.38, false],
    [`시접 ${[...new Set(edges.filter((e) => e.d > 0).map((e) => e.d))].join("/")}cm 포함`, 0.38, false],
  ];
  let y = la.y;
  const ls = piece.labelScale ?? 1;
  for (const [text, s0, bold] of lines) {
    if (!text) continue;
    const size = s0 * ls;
    prims.push({ t: "text", x: la.x, y, text, size, bold });
    y += size * 1.45;
  }

  if (showDims) {
    for (const e of edges) {
      if (e.kind === "fold") continue;
      const L = polylineLength(e.pts);
      const { p } = pointAtLength(e.pts, L / 2);
      prims.push({ t: "text", x: p.x, y: p.y - 0.25, text: `${EDGE_LABEL[e.kind]} ${L.toFixed(1)}`, size: 0.32, anchor: "middle", muted: true });
    }
  }

  const allPts = prims.flatMap((p) => (p.t === "path" ? p.pts : [pt(p.x, p.y)]));
  return { prims, box: bbox([...cut, ...allPts]) };
}

/** 10cm 검증 사각형 + 안내 */
export function checkSquare(at: Pt): Placed {
  const s = 10;
  const pts = [at, pt(at.x + s, at.y), pt(at.x + s, at.y + s), pt(at.x, at.y + s)];
  const prims: Prim[] = [
    path(pts, "box", true),
    { t: "text", x: at.x + s / 2, y: at.y + 4.6, text: "10 cm × 10 cm", size: 0.7, anchor: "middle", bold: true },
    { t: "text", x: at.x + s / 2, y: at.y + 5.6, text: "자로 재서 정확히 10cm인지 확인", size: 0.4, anchor: "middle" },
    { t: "text", x: at.x + s / 2, y: at.y + 6.3, text: "인쇄 시 '실제 크기(100%)' 선택", size: 0.4, anchor: "middle" },
  ];
  return { prims, box: bbox(pts) };
}

export type Block = { meta: SheetMeta; draft: TshirtDraft; seams: SeamConfig };

/** 주문 1건(또는 여러 건)을 한 장의 도면으로 배치. 결과 좌표는 (0,0)부터 시작하는 cm. */
export function layoutSheet(blocks: Block[], opts: { showDims?: boolean; gap?: number; margin?: number } = {}) {
  const gap = opts.gap ?? 2;
  const margin = opts.margin ?? 1.5;
  const prims: Prim[] = [];
  let y = margin;
  let maxX = 0;

  // 검증 사각형은 맨 위 한 번
  const sq = checkSquare(pt(margin, y + 1.2));
  prims.push({ t: "text", x: margin, y: y + 0.6, text: "more luv 패턴 스튜디오 · 재단용 실척 도면", size: 0.55, bold: true });
  prims.push(...sq.prims);
  const legendX = margin + 11.5;
  const legend: [Style, string][] = [
    ["cut", "재단선 (이 선을 따라 자름)"],
    ["finish", "완성선 (봉제선)"],
    ["fold", "골선 (원단 접는 선)"],
    ["notch", "맞춤점 (노치, 가위집)"],
  ];
  legend.forEach(([st, label], i) => {
    const ly = y + 2 + i * 1.1;
    prims.push(path([pt(legendX, ly), pt(legendX + 2.5, ly)], st));
    prims.push({ t: "text", x: legendX + 3, y: ly + 0.15, text: label, size: 0.42 });
  });
  y += 12.5;
  maxX = Math.max(maxX, legendX + 12);

  for (const b of blocks) {
    if (b.meta.sizeNote || b.meta.orderNo) {
      const title = [b.meta.orderNo && `주문 ${b.meta.orderNo}`, b.meta.petName, b.meta.breed, b.meta.design].filter(Boolean).join(" · ");
      prims.push({ t: "text", x: margin, y: y + 0.6, text: title, size: 0.6, bold: true });
      if (b.meta.sizeNote) prims.push({ t: "text", x: margin, y: y + 1.4, text: b.meta.sizeNote, size: 0.42, muted: true });
      // 2-2 적용된 보정 한 줄 (PDF 머리글)
      if (b.meta.adjustNote) prims.push({ t: "text", x: margin, y: y + 2.1, text: b.meta.adjustNote, size: 0.42, bold: true });
      y += b.meta.adjustNote ? 3.1 : 2.4;
    }
    let x = margin;
    let rowH = 0;
    for (const piece of b.draft.pieces) {
      const r = renderPiece(piece, b.seams, b.meta, opts.showDims);
      const d = pt(x - r.box.minX, y - r.box.minY);
      prims.push(...translate(r.prims, d));
      x += r.box.maxX - r.box.minX + gap;
      rowH = Math.max(rowH, r.box.maxY - r.box.minY);
    }
    maxX = Math.max(maxX, x - gap);
    y += rowH + gap * 1.5;
  }
  return { prims, width: maxX + margin, height: y - gap * 1.5 + margin };
}

/** 제도 보기 (보조선 + 완성선, 겹친 원래 제도 상태) */
export function draftView(draft: TshirtDraft): { prims: Prim[]; box: BBox } {
  const prims: Prim[] = [];
  for (const g of draft.guides) {
    prims.push(path([g.from, g.to], "guide"));
    if (g.label) prims.push({ t: "text", x: (g.from.x + g.to.x) / 2, y: (g.from.y + g.to.y) / 2 + 0.6, text: g.label, size: 0.4, anchor: "middle", muted: true });
  }
  for (const piece of draft.pieces) {
    let cur = piece.start;
    const pts: Pt[] = [];
    for (const e of piece.edges) {
      const p = flatten(cur, e.segs);
      pts.push(...p.slice(0, -1));
      cur = p[p.length - 1];
    }
    prims.push(path(pts, piece.key === "back" ? "cut" : "finish", true));
  }
  const all = prims.flatMap((p) => (p.t === "path" ? p.pts : []));
  return { prims, box: bbox(all) };
}

/** 조각 외곽선(완성선) 점 목록 */
function outlineOf(piece: PieceDef): Pt[] {
  let cur = piece.start;
  const pts: Pt[] = [];
  for (const e of piece.edges) {
    const p = flatten(cur, e.segs);
    pts.push(...p.slice(0, -1));
    cur = p[p.length - 1];
  }
  return pts;
}

/**
 * 2-3 보정 전/후 겹쳐 보기 — 조각별로 같은 좌표계에서 보정 전(회색 점선)과 보정 후(실선)를 겹친다.
 * 발표 캡처용으로도 쓰므로 범례와 조각 이름을 함께 그린다.
 */
export function overlayView(before: TshirtDraft, after: TshirtDraft, opts: { gap?: number } = {}): { prims: Prim[]; box: BBox } {
  const gap = opts.gap ?? 3;
  const prims: Prim[] = [];
  let x = 0;
  const top = 3.2; // 범례 영역
  prims.push(path([pt(0, 0.6), pt(2.5, 0.6)], "cut"));
  prims.push({ t: "text", x: 3, y: 0.8, text: "보정 후 (패턴에 쓰는 선)", size: 0.6 });
  prims.push(path([pt(0, 1.8), pt(2.5, 1.8)], "before"));
  prims.push({ t: "text", x: 3, y: 2.0, text: "보정 전 (엑셀 계산값 그대로)", size: 0.6, muted: true });
  after.pieces.forEach((pa, i) => {
    const pb = before.pieces[i];
    const a = outlineOf(pa);
    // 배판은 배 중심선(골, x=AN)에 맞춰 겹친다 — 둘레 보정으로 AN 이 바뀌어도 기준선이 같도록
    const shift = pa.key === "belly" ? (after.dims.AN ?? 0) - (before.dims.AN ?? 0) : 0;
    const b = pb ? outlineOf(pb).map((q) => pt(q.x + shift, q.y)) : [];
    const box = bbox([...a, ...b]);
    const d = pt(x - box.minX, top + 1 - box.minY);
    const mv = (ps: Pt[]) => ps.map((q) => add(q, d));
    if (b.length) prims.push(path(mv(b), "before", true));
    prims.push(path(mv(a), "cut", true));
    prims.push({ t: "text", x: x, y: top + 0.4, text: pa.name, size: 0.6, bold: true });
    x += box.maxX - box.minX + gap;
  });
  const all = prims.flatMap((p) => (p.t === "path" ? p.pts : [pt(p.x, p.y)]));
  return { prims, box: bbox(all) };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** 프리미티브 → SVG 문자열 (단위 cm, width/height 를 실제 cm 로 지정 → 브라우저 인쇄도 실척) */
export function toSVG(prims: Prim[], width: number, height: number, opts: { originX?: number; originY?: number } = {}): string {
  const ox = opts.originX ?? 0;
  const oy = opts.originY ?? 0;
  const body = prims
    .map((p) => {
      if (p.t === "path") {
        const s = STYLE[p.style];
        const dash = s.dash ? ` stroke-dasharray="${s.dash.map((v) => v / 10).join(" ")}"` : "";
        return `<path d="${p.d}" fill="none" stroke="${s.color}" stroke-width="${s.width / 10}"${dash} stroke-linejoin="round"/>`;
      }
      const tr = p.rotate ? ` transform="rotate(${p.rotate} ${p.x} ${p.y})"` : "";
      return `<text x="${p.x}" y="${p.y}" font-size="${p.size}" text-anchor="${p.anchor ?? "start"}" font-weight="${p.bold ? 700 : 400}" fill="${p.muted ? "#8A8586" : "#454243"}"${tr}>${esc(p.text)}</text>`;
    })
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}cm" height="${height}cm" viewBox="${ox} ${oy} ${width} ${height}" font-family="Pretendard, 'Apple SD Gothic Neo', sans-serif"><rect x="${ox}" y="${oy}" width="${width}" height="${height}" fill="#fff"/>\n${body}\n</svg>`;
}
