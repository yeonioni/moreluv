// 2-3 보정 규칙이 적용된 패턴 — 기존 기하 조건(외곽선 닫힘·봉제 변 길이 일치·시접 1cm·A4 분할·10cm 사각형)이 그대로 지켜지는지
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { PDFDocument } from "pdf-lib";
import { SIZE_CHART } from "@/lib/sizing";
import { buildBeforeDraft, buildBlock, DEFAULT_SEAMS, layoutSheet, overlayView, patternSVG, renderPiece, type PatternJob } from "@/lib/pattern";
import { flatten, polylineLength, dist, type Pt } from "@/lib/pattern/geom";
import { DEFAULT_ADJUST_RULES, type AdjustContext } from "@/lib/adjust";
import { renderPdf } from "@/lib/pdf";

type Piece = ReturnType<typeof buildBlock>["draft"]["pieces"][number];
function edgeLengths(piece: Piece) {
  let cur = piece.start;
  const out: Record<string, number> = {};
  for (const e of piece.edges) {
    const pts = flatten(cur, e.segs);
    out[e.kind] = (out[e.kind] ?? 0) + polylineLength(pts);
    cur = pts[pts.length - 1];
  }
  return { out, closed: dist(cur, piece.start) };
}
/** 배판 밑단 끝점 (배 중심, x=AN) — 배판 골선의 끝 */
const bellyHemPt = (p: Piece) => p.edges.find((e) => e.kind === "fold")!.segs[0].to as Pt;

const job = (body: PatternJob["body"], ctx: AdjustContext): PatternJob => ({
  body,
  design: "tshirt",
  meta: { orderNo: "T-ADJ", petName: "몽실" },
  adjust: { set: DEFAULT_ADJUST_RULES, ctx },
});

describe("보정 적용 패턴", () => {
  it("보정 규칙이 없으면 기존 결과와 동일", () => {
    const a = buildBlock({ body: { N: 22, C: 33, B: 24 }, design: "tshirt", meta: {} });
    expect(a.adjust.applied).toHaveLength(0);
    expect(a.computed).toEqual(a.adjust.before);
  });

  for (const row of SIZE_CHART) {
    it(`${row.size} 수컷: 배판 밑단이 2cm 짧아지고 봉제 맞닿는 변 길이는 일치`, () => {
      const plain = buildBlock(job(row, { sex: "f" }));
      const male = buildBlock(job(row, { sex: "m" }));
      const [, bellyF] = plain.draft.pieces;
      const [backM, bellyM] = male.draft.pieces;
      expect(bellyHemPt(bellyF).y - bellyHemPt(bellyM).y).toBeCloseTo(2, 6);
      const b = edgeLengths(backM);
      const f = edgeLengths(bellyM);
      expect(b.closed).toBeLessThan(1e-6);
      expect(f.closed).toBeLessThan(1e-6);
      expect(b.out.shoulder).toBeCloseTo(f.out.shoulder, 2);
      expect(b.out.side).toBeCloseTo(f.out.side, 2);
    });
  }

  it("수컷 비숑(장모) + 비신축: 여러 보정이 겹쳐도 닫힘·변 길이 일치·시접 1cm", () => {
    const blk = buildBlock(job({ N: 30, C: 42, B: 37 }, { sex: "m", coat: "long", fabric: { stretchType: "none" } }));
    expect(blk.adjust.applied.map((a) => a.tag)).toEqual(["수컷", "장모", "비신축"]);
    expect(blk.meta.adjustNote).toContain("수컷 · 배판 밑단 −2cm");
    const [back, belly] = blk.draft.pieces.map(edgeLengths);
    expect(back.closed).toBeLessThan(1e-6);
    expect(back.out.shoulder).toBeCloseTo(belly.out.shoulder, 2);
    expect(back.out.side).toBeCloseTo(belly.out.side, 2);
    // 몸판 폭 AN = (C+1)/2 이 둘레 보정만큼 커짐
    expect(blk.computed.body_base - blk.adjust.before.body_base).toBeCloseTo(2.5 / 2, 6);
    // 시접 1cm
    const r = renderPiece(blk.draft.pieces[1], DEFAULT_SEAMS, {});
    const cut = r.prims.find((p) => p.t === "path" && p.style === "cut") as { pts: Pt[] };
    const finish = r.prims.filter((p) => p.t === "path" && p.style === "finish").flatMap((p) => (p.t === "path" ? p.pts : []));
    const ds = finish.filter((_, i) => i % 7 === 3).map((p) => Math.min(...cut.pts.map((q) => dist(p, q))));
    const median = ds.sort((a, b) => a - b)[Math.floor(ds.length / 2)];
    expect(median).toBeGreaterThan(0.9);
    expect(median).toBeLessThan(1.1);
  });

  it("단두·통가슴(목너비·진동 보정)·장허리(등길이 ×1.03)도 봉제 변 길이 일치", () => {
    for (const ctx of [{ bodyType: "단두·통가슴" }, { bodyType: "장허리" }] as AdjustContext[]) {
      const blk = buildBlock(job({ N: 37, C: 58, B: 30 }, ctx));
      expect(blk.adjust.applied.length).toBe(1);
      const [back, belly] = blk.draft.pieces.map(edgeLengths);
      expect(back.out.shoulder).toBeCloseTo(belly.out.shoulder, 2);
      expect(back.out.side).toBeCloseTo(belly.out.side, 2);
    }
  });

  it("PDF 머리글에 적용된 보정 한 줄 + 10cm 사각형 유지 + A4 분할", async () => {
    const sheet = patternSVG([job({ N: 30, C: 42, B: 37 }, { sex: "m", coat: "long" })]);
    const texts = sheet.prims.filter((p) => p.t === "text").map((p) => (p.t === "text" ? p.text : ""));
    expect(texts.some((t) => t.startsWith("적용된 보정: 수컷 · 배판 밑단 −2cm / 장모"))).toBe(true);
    expect(texts).toContain("10 cm × 10 cm");
    const box = sheet.prims.find((p) => p.t === "path" && p.style === "box") as { pts: Pt[] };
    expect(dist(box.pts[0], box.pts[1])).toBeCloseTo(10, 6);
    const fontBytes = new Uint8Array(readFileSync(join(__dirname, "../../pdf/fonts/Pretendard-Regular.ttf")));
    const doc = await PDFDocument.load(await renderPdf(sheet, { format: "a4", fontBytes }));
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });

  it("보정 전/후 겹쳐 보기: 조각마다 회색 점선(보정 전) + 실선(보정 후)", () => {
    const j = job({ N: 30, C: 42, B: 37 }, { sex: "m" });
    const blk = buildBlock(j);
    const v = overlayView(buildBeforeDraft(j, blk.adjust), blk.draft);
    const before = v.prims.filter((p) => p.t === "path" && p.style === "before" && p.close);
    const after = v.prims.filter((p) => p.t === "path" && p.style === "cut" && p.close);
    expect(before).toHaveLength(2);
    expect(after).toHaveLength(2);
    expect(layoutSheet([blk]).prims.length).toBeGreaterThan(10);
  });
});
