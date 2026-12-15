import { NextResponse, type NextRequest } from "next/server";
import { getStaff } from "@/lib/server/session";
import { ordersPdf } from "@/lib/server/pattern-job";
import type { PdfFormat } from "@/lib/pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/pdf?ids=a,b&format=a4|a1|a0|roll&roll=914&record=0
export async function GET(req: NextRequest) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const ids = (sp.get("ids") ?? "").split(",").filter(Boolean).slice(0, 30);
  const format = (sp.get("format") ?? "a4") as PdfFormat;
  if (!ids.length || !["a4", "a1", "a0", "roll"].includes(format)) return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  try {
    const { bytes, title } = await ordersPdf(ids, format, staff, { record: sp.get("record") !== "0", rollWidthMm: Number(sp.get("roll")) || undefined });
    const name = encodeURIComponent(`${title}_${format}.pdf`);
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename*=UTF-8''${name}`, "Cache-Control": "no-store" },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
