// 2-2 보정 표시용 작은 부품 (서버·클라이언트 공용)
import type { Applied } from "@/lib/adjust";
import { Badge } from "@/components/ui";

/** "확인 필요" 배지 — 대표님이 확정하지 않은 가안값 */
export function ReviewBadge() {
  return <Badge tone="butter">확인 필요</Badge>;
}

/** 적용된 보정 칩 (예: 수컷 · 배판 밑단 −2cm). 이유는 툴팁으로 */
export function AdjustChip({ chip, reason, review }: { chip: string; reason?: string; review?: boolean }) {
  return (
    <span title={reason} className="inline-flex items-center gap-2 rounded-md border border-line-strong bg-surface px-2 py-1 text-[13px] font-medium text-ink">
      {chip}
      {review && <span className="text-xs font-semibold text-warn">확인 필요</span>}
    </span>
  );
}

export function AppliedChips({ applied, empty = "적용된 보정 없음" }: { applied: Applied[]; empty?: string }) {
  if (!applied.length) return <span className="text-[13px] text-muted">{empty}</span>;
  return (
    <div className="flex flex-wrap gap-2">
      {applied.map((a) => (
        <AdjustChip key={a.ruleId} chip={a.chip} reason={a.reason} review={a.needsReview} />
      ))}
    </div>
  );
}
