import { NextResponse } from "next/server";
import { uploadMeasurePhoto } from "@/lib/server/customer";
import { MAX_UPLOAD_BYTES } from "@/lib/server/image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 보호자 부위별 측정 사진 업로드 (선택) — multipart: part, file
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) return NextResponse.json({ ok: false, error: "사진이 너무 커요. 10MB 이하로 올려 주세요." }, { status: 413 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "잘못된 요청이에요." }, { status: 400 });
  }
  const file = form.get("file");
  const part = String(form.get("part") ?? "");
  if (!(file instanceof File)) return NextResponse.json({ ok: false, error: "사진을 선택해 주세요." }, { status: 400 });
  if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ ok: false, error: "사진이 너무 커요. 10MB 이하로 올려 주세요." }, { status: 413 });
  const res = await uploadMeasurePhoto(token, part, new Uint8Array(await file.arrayBuffer()));
  return NextResponse.json(res, { status: res.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
