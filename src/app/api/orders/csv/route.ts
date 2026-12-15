import { getStaff } from "@/lib/server/session";
import { computeOrderRows, loadMetricsInput, toCSV } from "@/lib/server/orders-export";

export const dynamic = "force-dynamic";

/** 주문 내역 CSV — 주문별 1행 (보고서·경연 자료용, 작업시간은 수기 기록과 합쳐 사용) */
export async function GET() {
  if (!(await getStaff())) return new Response("로그인이 필요합니다.", { status: 401 });
  const input = await loadMetricsInput();
  const rows = computeOrderRows(input).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const filename = `moreluv_orders_${day}.csv`;
  return new Response(toCSV(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(`몰럽_주문내역_${day}.csv`)}`,
      "Cache-Control": "no-store",
    },
  });
}
