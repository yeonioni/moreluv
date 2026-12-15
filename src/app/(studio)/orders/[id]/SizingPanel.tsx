// 2-1 치수 자동 계산 패널 — 대표님 엑셀(size_table.xlsx 시트 1)과 같은 열 이름·공식으로 계산 과정을 보여 준다.
import { ArrowRight, Download } from "lucide-react";
import { ButtonLink, cx, Section } from "@/components/ui";
import { AppliedChips } from "@/components/studio/adjust";
import { colIndex, displayFormula, INPUT_COL } from "@/lib/sizing/excel";
import type { AdjustResult } from "@/lib/adjust";
import type { RuleSet } from "@/lib/sizing";

const f2 = (v: number) => v.toFixed(2);
const INPUT_LABEL = { N: "목둘레", C: "가슴둘레", B: "등길이" } as const;

export function SizingPanel({
  orderId,
  adjust,
  ruleset,
  ruleVersion,
  adjustVersion,
  nearest,
  weightKg,
}: {
  orderId: string;
  adjust: AdjustResult;
  ruleset: RuleSet;
  ruleVersion: number;
  adjustVersion: number;
  nearest: string;
  weightKg: number;
}) {
  const changed = new Set(adjust.changedKeys);
  // 어떤 보정이 이 값을 직접 바꿨는지 (칩 문구)
  const why = new Map<string, string>();
  for (const a of adjust.applied) for (const e of a.effects) why.set(e.target, a.chip);
  const rows = [...ruleset.rules].filter((r) => r.col).sort((a, b) => colIndex(a.col!) - colIndex(b.col!));

  return (
    <Section
      title="치수 자동 계산"
      desc={`엑셀 시트 1 공식 v${ruleVersion} · 보정 규칙 v${adjustVersion} · 실측 3값 → ${rows.length}개 패턴 치수`}
      right={
        <ButtonLink href={`/api/orders/${orderId}/xlsx`} prefetch={false} variant="secondary" size="sm">
          <Download className="size-4" aria-hidden />
          엑셀 내보내기
        </ButtonLink>
      }
    >
      {/* 입력 3값 + 기성 사이즈 */}
      <div className="mb-6 flex flex-wrap items-end gap-x-10 gap-y-4">
        {(["N", "C", "B"] as const).map((k) => {
          const b = adjust.bodyBefore[k];
          const a = adjust.bodyAfter[k];
          const diff = Math.abs(a - b) > 1e-9;
          return (
            <div key={k}>
              <p className="text-xs text-muted">
                <span className="mr-1 font-mono">{INPUT_COL[k]}</span>
                {INPUT_LABEL[k]} <span className="font-mono">{k}</span>
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {diff ? (
                  <>
                    <span className="text-base font-normal text-muted line-through">{b}</span>
                    <ArrowRight className="mx-1 inline size-4 text-muted" aria-hidden />
                    <span className="text-primary">{Math.round(a * 100) / 100}</span>
                  </>
                ) : (
                  b
                )}
                <span className="ml-1 text-xs font-normal text-muted">cm</span>
              </p>
            </div>
          );
        })}
        <div>
          <p className="text-xs text-muted">
            <span className="mr-1 font-mono">AB</span>몸무게
          </p>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            {weightKg}
            <span className="ml-1 text-xs font-normal text-muted">kg</span>
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">가장 가까운 기성 사이즈</p>
          <p className="mt-1 text-xl font-semibold">{nearest}</p>
        </div>
      </div>

      <div className="mb-4">
        <AppliedChips applied={adjust.applied} empty="적용된 보정 없음 — 엑셀 계산값을 그대로 패턴에 씁니다" />
      </div>

      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="w-12 px-2 pb-2 font-medium">열</th>
              <th className="px-2 pb-2 font-medium">항목</th>
              <th className="px-2 pb-2 font-medium">공식</th>
              <th className="px-2 pb-2 text-right font-medium">엑셀 계산</th>
              <th className="px-2 pb-2 text-right font-medium">보정 후 (패턴 입력)</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((r) => {
              const isChanged = changed.has(r.key);
              return (
                <tr key={r.key} className={cx("border-t border-line", isChanged && "bg-primary-soft")}>
                  <td className="px-2 py-2 font-mono text-xs font-semibold text-ink-soft">{r.col}</td>
                  <td className="px-2 py-2 text-ink">{r.label}</td>
                  <td className="px-2 py-2 font-mono text-xs text-muted" title={r.note}>
                    {/lookup\(/.test(r.expr) ? displayFormula(r.expr, ruleset) : `=${displayFormula(r.expr, ruleset)}`}
                  </td>
                  <td className={cx("px-2 py-2 text-right", isChanged ? "text-muted line-through" : "text-ink")}>{f2(adjust.before[r.key])}</td>
                  <td className="px-2 py-2 text-right">
                    {isChanged ? (
                      <span className="font-semibold text-ink">
                        {f2(adjust.after[r.key])}
                        <span className="ml-2 text-xs font-normal text-ink-soft">{why.get(r.key) ?? "실측 보정 반영"}</span>
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
