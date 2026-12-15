import { NextResponse, type NextRequest } from "next/server";
import { getStaff } from "@/lib/server/session";
import { adjustContextOf, finalMeasurement, getAdjustVersion, getOrderFull, getRuleVersion } from "@/lib/server/repo";
import { sizingXlsx } from "@/lib/server/sizing-xlsx";
import { applyAdjust, STRETCH_LABEL } from "@/lib/adjust";
import { COAT_LABEL } from "@/lib/types";
import { DESIGN_LABEL } from "@/lib/pattern";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/orders/:id/xlsx — 2-1 치수 자동 계산 결과를 대표님 시트 형식으로
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getStaff())) return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const { id } = await ctx.params;
  const o = await getOrderFull(id);
  if (!o) return NextResponse.json({ error: "주문 없음" }, { status: 404 });
  const m = finalMeasurement(o);
  if (!m) return NextResponse.json({ error: "실측값이 없습니다." }, { status: 400 });
  try {
    const [rule, adj] = await Promise.all([getRuleVersion(o.rule_version_id), getAdjustVersion(o.adjust_version_id ?? null)]);
    const body = { N: Number(m.neck_cm), C: Number(m.chest_cm), B: Number(m.back_cm) };
    const adjust = applyAdjust(body, adjustContextOf(o, o.fabric), adj.rules, { ruleset: rule.rules, params: rule.pattern_params });
    const buf = await sizingXlsx({
      orderNo: o.order_no,
      petName: o.pet.name,
      breed: o.pet.breed?.name_ko ?? o.pet.breed_text,
      weightKg: Number(m.weight_kg),
      ruleset: rule.rules,
      adjust,
      info: [
        ["성별", o.pet.sex === "m" ? "수컷" : o.pet.sex === "f" ? "암컷" : "-"],
        ["모질", o.pet.coat ? COAT_LABEL[o.pet.coat] : "-"],
        ["체형", o.pet.breed?.body_type ?? "-"],
        ["디자인", DESIGN_LABEL[o.design]],
        ["원단", o.fabric ? `${o.fabric.name}${o.fabric.stretch_type ? ` (${STRETCH_LABEL[o.fabric.stretch_type]})` : ""}` : "-"],
        ["사이즈 공식", `v${rule.version}`],
        ["보정 규칙", `v${adj.version}`],
      ],
    });
    const name = encodeURIComponent(`${o.order_no}_${o.pet.name}_치수계산.xlsx`);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
