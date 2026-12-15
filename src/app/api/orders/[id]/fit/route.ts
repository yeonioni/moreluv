import { NextResponse, type NextRequest } from "next/server";
import { getStaff } from "@/lib/server/session";
import { getOrderFull } from "@/lib/server/repo";
import { generatePreview } from "@/lib/server/fitting";
import { MAX_UPLOAD_BYTES } from "@/lib/server/image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

// 1-3 작업자 가상 피팅 — multipart: file(새 사진) 또는 sourcePath(이미 올린 사진), design, fabricId
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const staff = await getStaff();
  if (!staff) return NextResponse.json({ ok: false, error: "로그인이 필요합니다." }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 64 * 1024) return NextResponse.json({ ok: false, error: "사진이 너무 커요. 10MB 이하로 올려 주세요." }, { status: 413 });
  const { id } = await ctx.params;
  const o = await getOrderFull(id);
  if (!o) return NextResponse.json({ ok: false, error: "주문 없음" }, { status: 404 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "잘못된 요청이에요." }, { status: 400 });
  }
  const file = form.get("file");
  const res = await generatePreview(
    o,
    {
      photo: file instanceof File ? new Uint8Array(await file.arrayBuffer()) : undefined,
      sourcePath: String(form.get("sourcePath") ?? "") || undefined,
      design: String(form.get("design") ?? ""),
      fabricId: String(form.get("fabricId") ?? "") || null,
    },
    staff,
  );
  return NextResponse.json(res, { status: res.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
