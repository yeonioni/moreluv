"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Save } from "lucide-react";
import { Button, ErrorText, Field, Input, cx, inputCls } from "@/components/ui";
import { checkRuleSet, computeSizes, SIZE_CHART, type RuleSet, type SizeRule } from "@/lib/sizing";
import { parse } from "@/lib/sizing/expr";
import { DEFAULT_PATTERN_PARAMS, PARAM_LABEL, patternSVG, resolveParams, type PatternParams } from "@/lib/pattern";
import { saveRuleVersion, type Result } from "./actions";

type Props = {
  baseId: string;
  baseVersion: number;
  baseRules: RuleSet;
  baseParams: PatternParams;
  activeVersion: number;
  activeRules: RuleSet;
  activeParams: PatternParams;
};

const PARAM_KEYS = Object.keys(DEFAULT_PATTERN_PARAMS) as (keyof PatternParams)[];
const fmt = (v: number | undefined) => (v == null || !Number.isFinite(v) ? "–" : (Math.round(v * 100) / 100).toString());
const differs = (a: number | undefined, b: number | undefined) => a != null && b != null && Math.abs(a - b) > 0.005;

function exprError(expr: string): string | null {
  try {
    parse(expr);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

function safeCompute(rs: RuleSet) {
  try {
    return SIZE_CHART.map((s) => computeSizes(s, rs));
  } catch {
    return null;
  }
}

export function RuleEditor(p: Props) {
  const router = useRouter();
  const [rules, setRules] = useState<SizeRule[]>(() => p.baseRules.rules.map((r) => ({ ...r })));
  const [params, setParams] = useState<PatternParams>(() => ({ ...DEFAULT_PATTERN_PARAMS, ...p.baseParams }));
  const [note, setNote] = useState("");
  const [activateNow, setActivateNow] = useState(true);
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [res, setRes] = useState<Result>({});
  const [saving, start] = useTransition();

  const ruleset: RuleSet = useMemo(() => ({ tables: p.baseRules.tables, rules }), [p.baseRules.tables, rules]);
  const setError = useMemo(() => checkRuleSet(ruleset), [ruleset]);
  const edited = useMemo(() => (setError ? null : safeCompute(ruleset)), [ruleset, setError]);
  const active = useMemo(() => safeCompute(p.activeRules), [p.activeRules]);
  const activeKeys = useMemo(() => new Map(p.activeRules.rules.map((r) => [r.key, r.expr])), [p.activeRules]);
  const baseExpr = useMemo(() => new Map(p.baseRules.rules.map((r) => [r.key, r.expr])), [p.baseRules]);

  const paramVals = useMemo(() => {
    if (!edited) return null;
    try {
      return { ok: resolveParams(edited[0], params), error: null };
    } catch (e) {
      return { ok: null, error: (e as Error).message };
    }
  }, [edited, params]);

  const svg = useMemo(() => {
    if (setError || paramVals?.error) return null;
    try {
      const s = SIZE_CHART[0];
      return patternSVG([{ body: { N: s.N, C: s.C, B: s.B }, design: "tshirt", ruleset, params, meta: { petName: "미리보기", sizeNote: `S 사이즈 (목 ${s.N} · 가슴 ${s.C} · 등길이 ${s.B} cm)` } }]).svg;
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [ruleset, params, setError, paramVals]);

  const changedCount = rules.filter((r) => r.expr.trim() !== (baseExpr.get(r.key) ?? "").trim()).length + PARAM_KEYS.filter((k) => params[k].trim() !== (p.baseParams[k] ?? DEFAULT_PATTERN_PARAMS[k]).trim()).length;

  const rowChanged = (r: SizeRule) =>
    r.expr.trim() !== (activeKeys.get(r.key) ?? "").trim() || (edited && active ? SIZE_CHART.some((_, s) => differs(edited[s][r.key], active[s][r.key])) : false);

  const shown = rules.map((r, i) => ({ r, i })).filter(({ r }) => !onlyChanged || rowChanged(r));

  const save = () =>
    start(async () => {
      const out = await saveRuleVersion({ rules: ruleset, params, note, activate: activateNow, baseId: p.baseId });
      setRes(out);
      if (out.ok) router.push(activateNow ? "/settings#rules" : `/settings?base=${out.id}#rules`);
    });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
        <span className="font-medium text-ink">v{p.baseVersion} 기준으로 편집</span>
        <span className="inline-flex items-center gap-2 text-muted">
          <span className="size-3 rounded-sm border border-primary/40 bg-primary-soft" aria-hidden />
          적용 중인 v{p.activeVersion}와 값이 다른 칸
        </span>
        <label className="ml-auto flex h-8 cursor-pointer items-center gap-2 text-ink-soft hover:text-ink">
          <input type="checkbox" className="size-4 accent-primary" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />
          달라진 행만
        </label>
      </div>

      {setError && <ErrorText>공식 오류: {setError}</ErrorText>}

      <div className="mt-4 max-h-[70vh] overflow-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[1040px] text-sm tabular-nums">
          <thead className="sticky top-0 z-10 bg-subtle text-left text-xs text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">열</th>
              <th className="px-3 py-2 font-medium">항목 (키)</th>
              <th className="px-3 py-2 font-medium">공식</th>
              {SIZE_CHART.map((s) => (
                <th key={s.size} className="px-2 py-2 text-right font-medium">
                  <span className="text-ink-soft">{s.size}</span>
                  <div className="text-[11px] font-normal">
                    {s.N}/{s.C}/{s.B}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ r, i }) => {
              const err = exprError(r.expr);
              const changedFromBase = r.expr.trim() !== (baseExpr.get(r.key) ?? "").trim();
              return (
                <tr key={r.key} className="border-t border-line align-top transition-colors hover:bg-subtle">
                  <td className="px-3 py-2 font-mono text-xs text-muted">{r.col ?? ""}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-ink">{r.label}</div>
                    <div className="font-mono text-xs text-muted">{r.key}</div>
                    {r.note && <div className="mt-1 max-w-56 text-xs text-ink-soft">{r.note}</div>}
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={r.expr}
                      aria-label={`${r.label} 공식`}
                      aria-invalid={!!err}
                      spellCheck={false}
                      onChange={(e) => {
                        const v = e.target.value;
                        setRes({});
                        setRules((rs) => rs.map((x, j) => (j === i ? { ...x, expr: v } : x)));
                      }}
                      className={cx(
                        "h-9 w-52 rounded-lg border bg-surface px-3 font-mono text-[13px] text-ink outline-none transition-colors focus:ring-2 focus:ring-primary/20 focus-visible:outline-none",
                        err ? "border-bad" : changedFromBase ? "border-primary" : "border-line-strong hover:border-muted focus:border-primary",
                      )}
                    />
                    {err && <div className="mt-1 text-xs text-bad">{err}</div>}
                  </td>
                  {SIZE_CHART.map((s, si) => {
                    const v = edited?.[si][r.key];
                    const a = active?.[si][r.key];
                    const d = differs(v, a);
                    return (
                      <td key={s.size} className={cx("px-2 py-2 text-right", d && "bg-primary-soft font-semibold")} title={d ? `v${p.activeVersion}: ${fmt(a)}` : undefined}>
                        {fmt(v)}
                        {d && <div className="text-[11px] font-normal text-muted line-through">{fmt(a)}</div>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={3 + SIZE_CHART.length} className="px-3 py-12 text-center text-[13px] text-muted">
                  현재 적용 버전과 달라진 행이 없습니다.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">
        숫자, N(목)·C(가슴)·B(등길이), 다른 항목 키, + − × ÷, 괄호, lookup(표이름, 값) · 표: {Object.keys(p.baseRules.tables).join(", ") || "없음"} (표 값 수정은 개발 요청)
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <h3 className="text-sm font-semibold">제도 파라미터</h3>
          <p className="mt-1 mb-4 text-[13px] text-muted">Q14 미확정값 · 공식 키를 쓸 수 있음 · 오른쪽 값은 S 사이즈</p>
          <div className="space-y-4">
            {PARAM_KEYS.map((k) => {
              const changed = params[k].trim() !== (p.baseParams[k] ?? DEFAULT_PATTERN_PARAMS[k]).trim();
              const diffActive = params[k].trim() !== (p.activeParams[k] ?? DEFAULT_PATTERN_PARAMS[k]).trim();
              return (
                <Field key={k} label={PARAM_LABEL[k]} hint={diffActive ? `현재 적용 v${p.activeVersion}: ${p.activeParams[k] ?? DEFAULT_PATTERN_PARAMS[k]}` : undefined}>
                  <div className="flex items-center gap-3">
                    <input
                      value={params[k]}
                      spellCheck={false}
                      onChange={(e) => {
                        setRes({});
                        setParams((x) => ({ ...x, [k]: e.target.value }));
                      }}
                      className={cx(inputCls, "font-mono text-[13px]", changed && "border-primary")}
                    />
                    <span className="w-20 shrink-0 text-right text-sm font-medium tabular-nums">{paramVals?.ok ? `${fmt(paramVals.ok[k])}cm` : "–"}</span>
                  </div>
                </Field>
              );
            })}
            {paramVals?.error && <ErrorText>파라미터 오류: {paramVals.error}</ErrorText>}
          </div>
        </div>
        <div>
          <h3 className="mb-4 text-sm font-semibold">
            패턴 미리보기 <span className="font-normal text-muted">S 사이즈</span>
          </h3>
          <div className="max-h-[560px] overflow-auto rounded-xl border border-line bg-surface p-2 [&_svg]:h-auto [&_svg]:w-full">
            {typeof svg === "string" ? (
              <div dangerouslySetInnerHTML={{ __html: svg }} />
            ) : (
              <p className="px-6 py-16 text-center text-[13px] text-bad">{svg?.error ?? "공식 오류를 고치면 미리보기가 표시됩니다."}</p>
            )}
          </div>
        </div>
      </div>

      <div className="mt-8 max-w-2xl space-y-4 border-t border-line pt-6">
        <Field label="변경 메모" hint="예: Q3 답변 반영 — 등 목점 N/8 확정">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="무엇을 왜 바꿨는지" />
        </Field>
        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={activateNow} onChange={(e) => setActivateNow(e.target.checked)} />
          <span>
            저장 후 바로 적용
            <span className="block text-[13px] text-muted">새 주문부터 사용, 기존 주문은 생성 당시 버전 유지</span>
          </span>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={saving || !!setError || !!paramVals?.error || changedCount === 0}>
            <Save className="size-4" aria-hidden />
            {saving ? "저장 중…" : `새 버전으로 저장${changedCount ? ` (${changedCount}곳 변경)` : ""}`}
          </Button>
          <Button
            variant="ghost"
            disabled={saving || changedCount === 0}
            onClick={() => {
              setRules(p.baseRules.rules.map((r) => ({ ...r })));
              setParams({ ...DEFAULT_PATTERN_PARAMS, ...p.baseParams });
              setRes({});
            }}
          >
            <RotateCcw className="size-4" aria-hidden />
            되돌리기
          </Button>
        </div>
        <ErrorText>{res.error}</ErrorText>
        {res.ok && (
          <p className="text-[13px] font-medium text-ok" role="status">
            {res.ok}
          </p>
        )}
      </div>
    </div>
  );
}
