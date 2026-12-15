import { NextResponse, type NextRequest } from "next/server";
import { getStaff } from "@/lib/server/session";
import { getOrderFull } from "@/lib/server/repo";
import { jobForOrder } from "@/lib/server/pattern-job";
import { buildBeforeDraft, buildBlock, draftView, layoutSheet, overlayView, toSVG, SUPPORTED_DESIGNS, type Design } from "@/lib/pattern";

export const dynamic = "force-dynamic";

// GET /api/orders/:id/svg?view=sheet|draft|overlay&dims=1&design=tshirt  — 미리보기 (출력 기록 안 남김)
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getStaff())) return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const { id } = await ctx.params;
  const o = await getOrderFull(id);
  if (!o) return NextResponse.json({ error: "주문 없음" }, { status: 404 });
  const sp = req.nextUrl.searchParams;
  const design = sp.get("design") as Design | null;
  try {
    const { job } = await jobForOrder(o, { design: design && SUPPORTED_DESIGNS.includes(design) ? design : undefined });
    const block = buildBlock(job);
    let svg: string;
    if (sp.get("view") === "overlay") {
      // 보정 전(회색 점선) / 보정 후(실선) 겹쳐 보기
      const d = overlayView(buildBeforeDraft(job, block.adjust), block.draft);
      const p = 1.5;
      svg = toSVG(d.prims, d.box.maxX - d.box.minX + 2 * p, d.box.maxY - d.box.minY + 2 * p, { originX: d.box.minX - p, originY: d.box.minY - p });
    } else if (sp.get("view") === "draft") {
      const d = draftView(block.draft);
      const p = 2;
      svg = toSVG(d.prims, d.box.maxX - d.box.minX + 2 * p, d.box.maxY - d.box.minY + 2 * p, { originX: d.box.minX - p, originY: d.box.minY - p });
    } else {
      const s = layoutSheet([block], { showDims: sp.get("dims") === "1" });
      svg = toSVG(s.prims, s.width, s.height);
    }
    return new NextResponse(svg, { headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
