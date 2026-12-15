import { NextResponse } from "next/server";
import { customerView } from "@/lib/server/customer";

export const dynamic = "force-dynamic";

// 보호자 측정 링크 요약 + 활성 측정 가이드 (로그인 없음, 토큰으로만 접근)
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try {
    const view = await customerView(token);
    return NextResponse.json(view, { status: view.kind === "invalid" ? 404 : 200, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/m] 조회 실패", e);
    return NextResponse.json({ error: "잠시 후 다시 시도해 주세요." }, { status: 500 });
  }
}
