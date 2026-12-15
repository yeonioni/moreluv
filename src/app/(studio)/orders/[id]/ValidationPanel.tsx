"use client";
import { useState, useTransition } from "react";
import { ArrowRight, Check, Copy, PenLine, ShieldAlert, Wand2 } from "lucide-react";
import { Button, cx, ErrorText, Field, GradeBadge, Note, NumInput, Section } from "@/components/ui";
import { PART_LABEL, type Finding, type Grade, type PartResult, type RatioResult, type ValidationResult } from "@/lib/validation";
import type { Validation } from "@/lib/types";
import { acceptSuggestionAction, addMeasurementAction, proceedAction, revalidateLlmAction } from "../actions";

const DOT: Record<Grade, string> = { ok: "bg-ok", warn: "bg-warn", remeasure: "bg-bad" };
const ROW = "grid grid-cols-[88px_minmax(0,1fr)_96px] items-center gap-4 border-t border-line py-4 sm:grid-cols-[112px_72px_minmax(0,1fr)_104px]";

/** 입력값 vs 견종 정상 범위 막대 */
function Bar({ value, low, high, mean, sd, grade }: { value: number; low: number; high: number; mean: number; sd: number; grade: Grade }) {
  const lo = Math.min(mean - 3.2 * sd, value) - 1;
  const hi = Math.max(mean + 3.2 * sd, value) + 1;
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <div className="relative h-4" aria-hidden>
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-subtle" />
      <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-warn/25" style={{ left: x(mean - 2.5 * sd), right: `calc(100% - ${x(mean + 2.5 * sd)})` }} />
      <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-ok/50" style={{ left: x(low), right: `calc(100% - ${x(high)})` }} />
      <div className="absolute top-0 h-4 w-px bg-ink/30" style={{ left: x(mean) }} />
      <div className={cx("absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-canvas", DOT[grade])} style={{ left: x(value) }} />
    </div>
  );
}

function PartRow({ p }: { p: PartResult }) {
  const has = p.mean != null && p.sd != null && p.low != null && p.high != null;
  return (
    <div className={ROW}>
      <span className="text-sm font-medium">{PART_LABEL[p.part]}</span>
      <span className="hidden text-right text-[15px] font-semibold tabular-nums sm:block">
        {p.raw}
        <span className="ml-1 text-xs font-normal text-muted">cm</span>
      </span>
      <div className="min-w-0">
        <span className="mb-1 block text-[15px] font-semibold tabular-nums sm:hidden">{p.raw}cm</span>
        {has ? (
          <>
            <Bar value={p.value} low={p.low!} high={p.high!} mean={p.mean!} sd={p.sd!} grade={p.grade} />
            <p className="mt-1 text-xs tabular-nums text-muted">
              평균 {p.mean!.toFixed(1)} · 정상 {p.low!.toFixed(1)}–{p.high!.toFixed(1)} · z {(p.z ?? 0).toFixed(1)}
              {p.value !== p.raw && ` · 모질 보정 ${p.value.toFixed(1)}`}
            </p>
          </>
        ) : (
          <p className="text-xs text-muted">견종 데이터 부족 — 비율로만 검증</p>
        )}
      </div>
      <span className="text-right">
        <GradeBadge grade={p.grade} size="sm" />
      </span>
    </div>
  );
}

function RatioRow({ r }: { r: RatioResult }) {
  const span = r.max - r.min;
  const lo = r.min - span * 0.4;
  const hi = r.max + span * 0.4;
  const x = (v: number) => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100))}%`;
  return (
    <div className={ROW}>
      <span className="text-sm font-medium">{r.label}</span>
      <span className="hidden text-right text-[15px] font-semibold tabular-nums sm:block">{r.value.toFixed(2)}</span>
      <div className="min-w-0">
        <span className="mb-1 block text-[15px] font-semibold tabular-nums sm:hidden">{r.value.toFixed(2)}</span>
        <div className="relative h-4" aria-hidden>
          <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-subtle" />
          <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-ok/50" style={{ left: x(r.min), right: `calc(100% - ${x(r.max)})` }} />
          <div className={cx("absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-canvas", DOT[r.grade])} style={{ left: x(r.value) }} />
        </div>
        <p className="mt-1 text-xs tabular-nums text-muted">
          범위 {r.min.toFixed(2)}–{r.max.toFixed(2)}
        </p>
      </div>
      <span className="text-right">
        <GradeBadge grade={r.grade} size="sm" />
      </span>
    </div>
  );
}

/** 1-2 AI가 걸러낸 측정 오류 — 어떤 부위가 왜 의심되는지 + 보정 추천값 */
function Findings({ findings, measurement }: { findings: Finding[]; measurement: Record<string, number> }) {
  return (
    <div className="mb-8 rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <ShieldAlert className="size-4 text-bad" aria-hidden />
        <h3 className="text-sm font-semibold">AI가 걸러낸 측정 오류 {findings.length}건</h3>
        <span className="ml-auto text-xs text-muted">견종 통계·비율 규칙으로 판정 · 문장은 AI가 정리</span>
      </div>
      <ul>
        {findings.map((f, i) => {
          const raw = f.part === "weight" ? null : measurement[`${f.part}_cm`];
          return (
            <li key={i} className="grid gap-x-4 gap-y-1 border-t border-line px-4 py-3 first:border-t-0 sm:grid-cols-[88px_minmax(0,1fr)_auto] sm:items-center">
              <span className="flex items-center gap-2 text-[13px] font-semibold">
                <span className={cx("size-2 rounded-full", DOT[f.grade])} aria-hidden />
                {f.part === "weight" ? "체중" : PART_LABEL[f.part]}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{f.title}</p>
                <p className="mt-1 text-xs tabular-nums text-muted">{f.evidence}</p>
              </div>
              {f.suggested != null && raw != null ? (
                <span className="text-sm tabular-nums sm:text-right">
                  <span className="text-muted line-through">{raw}</span>
                  <ArrowRight className="mx-1 inline size-3 text-muted" aria-hidden />
                  <b>{f.suggested}cm</b>
                  <span className="ml-1 text-xs text-muted">추천</span>
                </span>
              ) : (
                <span />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ValidationPanel({
  orderId,
  validation,
  measurement,
  canProceed,
  decided,
}: {
  orderId: string;
  validation: Validation;
  measurement: { id: string; weight_kg: number; neck_cm: number; chest_cm: number; back_cm: number };
  canProceed: boolean;
  decided: boolean;
}) {
  const r = validation.details as ValidationResult;
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [m, setM] = useState({
    weightKg: String(measurement.weight_kg),
    neck: String(validation.suggested.neck ?? measurement.neck_cm),
    chest: String(validation.suggested.chest ?? measurement.chest_cm),
    back: String(validation.suggested.back ?? measurement.back_cm),
  });
  const run = (f: () => Promise<{ error?: string } | undefined>) =>
    start(async () => {
      setError(undefined);
      const res = await f();
      if (res?.error) setError(res.error);
      else setEditing(false);
    });
  const suggest = Object.entries(validation.suggested ?? {});
  const sexNote =
    r.basis !== "breed" || !r.sexBasis
      ? ""
      : r.sexBasis === "same"
        ? " · 같은 성별끼리 비교"
        : ` · 같은 성별 데이터 부족(${r.sexSampleCount ?? 0}건) — 성별 구분 없이 비교`;
  const basis =
    (r.basis === "breed" ? `같은 견종 ${r.sampleCount}건 기준 · 체중 ${measurement.weight_kg}kg 정규화` : `견종 데이터 부족(${r.sampleCount}건) · 사이즈표·공통 비율로 대체`) + sexNote;
  const findings = r.findings ?? [];

  return (
    <Section title="치수 검증" desc={basis} right={<GradeBadge grade={r.grade} size="lg" />}>
      {findings.length > 0 && <Findings findings={findings} measurement={measurement as unknown as Record<string, number>} />}
      <div className="border-b border-line">
        {r.parts.map((p) => (
          <PartRow key={p.part} p={p} />
        ))}
        {r.ratios.map((x) => (
          <RatioRow key={x.key} r={x} />
        ))}
        <div className={ROW}>
          <span className="text-sm font-medium">체중–사이즈</span>
          <span className="hidden text-right text-[15px] font-semibold sm:block">{r.sizeCheck.byBody}</span>
          <span className="text-[13px] text-ink-soft">
            체중 기준 {r.sizeCheck.byWeight} · 실측 기준 {r.sizeCheck.byBody}
            <span className="text-muted"> ({r.sizeCheck.gap}단계 차이)</span>
          </span>
          <span className="text-right">
            <GradeBadge grade={r.sizeCheck.grade} size="sm" />
          </span>
        </div>
      </div>

      {(validation.llm_message || r.reasons.length > 0) && (
        <Note tone={r.grade === "ok" ? "default" : "primary"} className="mt-6">
          <p className="whitespace-pre-line text-ink">{validation.llm_message ?? r.reasons.join("\n")}</p>
        </Note>
      )}

      {suggest.length > 0 && (
        <div className="mt-6 flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <span className="text-[13px] font-medium text-ink-soft">보정 추천</span>
          {suggest.map(([k, v]) => (
            <span key={k} className="text-sm tabular-nums">
              {PART_LABEL[k as "neck"]} <span className="text-muted line-through">{measurement[`${k}_cm` as "neck_cm"]}</span>
              <ArrowRight className="mx-1 inline size-3 text-muted" aria-hidden />
              <b>{v}cm</b>
            </span>
          ))}
        </div>
      )}

      {validation.customer_message && (
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-medium text-ink-soft">보호자 재측정 안내문</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void navigator.clipboard.writeText(validation.customer_message!);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              {copied ? "복사됨" : "복사"}
            </Button>
          </div>
          <Note>
            <p className="whitespace-pre-line text-ink-soft">{validation.customer_message}</p>
          </Note>
        </div>
      )}

      {editing && (
        <div className="mt-6 border-t border-line pt-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Field label="체중">
              <NumInput unit="kg" value={m.weightKg} onChange={(e) => setM({ ...m, weightKg: e.target.value })} />
            </Field>
            <Field label="목둘레">
              <NumInput value={m.neck} onChange={(e) => setM({ ...m, neck: e.target.value })} />
            </Field>
            <Field label="가슴둘레">
              <NumInput value={m.chest} onChange={(e) => setM({ ...m, chest: e.target.value })} />
            </Field>
            <Field label="등길이">
              <NumInput value={m.back} onChange={(e) => setM({ ...m, back: e.target.value })} />
            </Field>
          </div>
          <p className="mt-2 text-xs text-muted">원래 값은 이력에 남고, 수정값으로 다시 검증합니다.</p>
          <div className="mt-4 flex gap-2">
            <Button disabled={pending} onClick={() => run(() => addMeasurementAction(orderId, m, measurement.id))}>
              수정값으로 다시 검증
            </Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              취소
            </Button>
          </div>
        </div>
      )}

      <ErrorText>{error}</ErrorText>
      {!decided && !editing && (
        <div className="mt-8 flex flex-wrap items-center gap-2">
          {canProceed && (
            <Button disabled={pending} onClick={() => run(() => proceedAction(orderId, validation.id, r.grade))} variant={r.grade === "ok" ? "primary" : "secondary"}>
              {r.grade === "ok" ? "패턴 만들기" : "이 값으로 진행"}
              <ArrowRight className="size-4" aria-hidden />
            </Button>
          )}
          {suggest.length > 0 && (
            <Button disabled={pending} onClick={() => run(() => acceptSuggestionAction(orderId, validation.id))}>
              <Wand2 className="size-4" aria-hidden />
              추천값 적용
            </Button>
          )}
          <Button variant="ghost" disabled={pending} onClick={() => setEditing(true)}>
            <PenLine className="size-4" aria-hidden />값 수정
          </Button>
          {r.grade !== "ok" && !validation.llm_message && (
            <Button variant="ghost" disabled={pending} onClick={() => run(() => revalidateLlmAction(orderId, measurement.id))}>
              다시 검증
            </Button>
          )}
          {pending && <span className="text-[13px] text-muted">처리 중…</span>}
        </div>
      )}
    </Section>
  );
}
