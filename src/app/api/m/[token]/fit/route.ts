import { NextResponse } from "next/server";
import { resolveToken } from "@/lib/server/customer";
import { generatePreview } from "@/lib/server/fitting";
import { MAX_UPLOAD_BYTES } from "@/lib/server/image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180; // 이미지 편집 생성

// 1-3 보호자 가상 피팅 미리보기 — multipart: file, design, fabricId
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES + 64 * 1024) return NextResponse.json({ ok: false, error: "사진이 너무 커요. 10MB 이하로 올려 주세요." }, { status: 413 });
  const r = await resolveToken(token);
  if (r.kind !== "ok" || r.order.status === "canceled") return NextResponse.json({ ok: false, error: "링크를 사용할 수 없어요." }, { status: 404 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "잘못된 요청이에요." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ ok: false, error: "강아지 사진을 올려 주세요." }, { status: 400 });
  const res = await generatePreview(r.order, { photo: new Uint8Array(await file.arrayBuffer()), design: String(form.get("design") ?? ""), fabricId: String(form.get("fabricId") ?? "") || null }, "보호자");
  return NextResponse.json(res, { status: res.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
