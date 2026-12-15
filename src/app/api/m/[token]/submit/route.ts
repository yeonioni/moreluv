import { NextResponse } from "next/server";
import { submitCustomer } from "@/lib/server/customer";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // 검증 + 안내문(LLM) 생성

// 보호자 실측값 제출 → F2 검증. 응답에는 판정 등급·재측정 부위·안내문만 (내부 z-score 없음)
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > 20_000) return NextResponse.json({ ok: false, error: "요청이 너무 커요." }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ ok: false, error: "잘못된 요청이에요." }, { status: 400 });
  }
  const res = await submitCustomer(token, body);
  return NextResponse.json(res, { status: res.ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}
