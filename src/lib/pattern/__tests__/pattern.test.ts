import { describe, expect, it } from "vitest";
import { writeFileSync } from "fs";
import { join } from "path";
import { computeSizes, SIZE_CHART } from "@/lib/sizing";
import { draftTshirt, draftView, patternSVG, toSVG, renderPiece, DEFAULT_SEAMS } from "@/lib/pattern";
import { flatten, polylineLength, dist, signedArea, type Pt } from "@/lib/pattern/geom";

function edgeLengths(piece: ReturnType<typeof draftTshirt>["pieces"][number]) {
  let cur = piece.start;
  const out: Record<string, number> = {};
  for (const e of piece.edges) {
    const pts = flatten(cur, e.segs);
    out[e.kind] = (out[e.kind] ?? 0) + polylineLength(pts);
    cur = pts[pts.length - 1];
  }
  return { out, closed: dist(cur, piece.start) };
}

describe("티셔츠 패턴 기하", () => {
  for (const row of SIZE_CHART) {
    it(`${row.size}: 외곽선 닫힘 · 봉제 맞닿는 변 길이 일치`, () => {
      const d = draftTshirt(computeSizes(row));
      const [back, belly] = d.pieces.map(edgeLengths);
      expect(back.closed).toBeLessThan(1e-6);
      expect(belly.closed).toBeLessThan(1e-6);
      // 어깨선: 등판 = 배판 (h3 = AG)
      expect(back.out.shoulder).toBeCloseTo(belly.out.shoulder, 2);
      // 옆선(배판 연결): 등판과 배판이 같은 선을 공유
      expect(back.out.side).toBeCloseTo(belly.out.side, 2);
    });
  }

  it("S 사이즈 점 좌표가 대표님 제도 그림과 일치 (±0.15cm)", () => {
    const d = draftTshirt(computeSizes({ N: 22, C: 33, B: 24 }));
    const [back] = d.pieces;
    const shoulderEnd = back.edges[1].segs[0].to as Pt;
    expect(shoulderEnd.x).toBeCloseTo(9.3, 1); // 그림 9.22
    expect(shoulderEnd.y).toBeCloseTo(-0.86, 1); // 그림 -0.88
    expect(d.dims.backW).toBeCloseTo(11.33, 2);
  });

  it("시접: 재단선이 완성선에서 1cm 떨어짐", () => {
    const d = draftTshirt(computeSizes({ N: 26, C: 42, B: 30 }));
    const r = renderPiece(d.pieces[1], DEFAULT_SEAMS, {});
    const cut = r.prims.find((p) => p.t === "path" && p.style === "cut");
    expect(cut).toBeTruthy();
    const finish = r.prims.filter((p) => p.t === "path" && p.style === "finish").flatMap((p) => (p.t === "path" ? p.pts : []));
    // 완성선의 각 점에서 재단선까지 최소거리 ≈ 1cm (모서리 제외 표본)
    const cutPts = (cut as { pts: Pt[] }).pts;
    const samples = finish.filter((_, i) => i % 7 === 3);
    const ds = samples.map((p) => Math.min(...cutPts.map((q) => dist(p, q))));
    const median = ds.sort((a, b) => a - b)[Math.floor(ds.length / 2)];
    expect(median).toBeGreaterThan(0.9);
    expect(median).toBeLessThan(1.1);
    // 재단선은 완성선 바깥 (면적이 더 큼)
    expect(Math.abs(signedArea(cutPts))).toBeGreaterThan(Math.abs(signedArea(finish)) + 5);
  });

  it("SVG 생성 (실척 cm 단위)", () => {
    const r = patternSVG([{ body: { N: 22, C: 33, B: 24 }, design: "tshirt", meta: { orderNo: "T-0001", petName: "콩이" } }]);
    expect(r.svg).toContain(`width="${r.width}cm"`);
    if (process.env.DUMP_DIR) {
      writeFileSync(join(process.env.DUMP_DIR, "sheet_S.svg"), patternSVG([{ body: { N: 22, C: 33, B: 24 }, design: "tshirt", meta: { orderNo: "T-0001", petName: "콩이", breed: "푸들" } }], { showDims: true }).svg);
      const dv = draftView(draftTshirt(computeSizes({ N: 22, C: 33, B: 24 })));
      const p = 2;
      writeFileSync(join(process.env.DUMP_DIR, "draft_S.svg"), toSVG(dv.prims, dv.box.maxX - dv.box.minX + 2 * p, dv.box.maxY - dv.box.minY + 2 * p, { originX: dv.box.minX - p, originY: dv.box.minY - p }));
    }
  });
});
