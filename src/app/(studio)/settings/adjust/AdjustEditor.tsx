"use client";
import { useMemo, useState, useTransition } from "react";
import { ArrowRight, ChevronDown, Plus, Trash2 } from "lucide-react";
import { Button, Chips, cx, ErrorText, Field, Input, NumInput, Select } from "@/components/ui";
import {
  applyAdjust,
  BODY_TYPES,
  chipText,
  condText,
  COAT_LABEL_ADJ,
  SEX_LABEL,
  STRETCH_LABEL,
  targetLabel,
  targetOptions,
  type AdjustContext,
  type AdjustRule,
  type AdjustRuleSet,
  type Sex,
  type StretchType,
} from "@/lib/adjust";
import type { RuleSet } from "@/lib/sizing";
import type { Coat } from "@/lib/validation";
import { AdjustChip, ReviewBadge } from "@/components/studio/adjust";
import { activateAdjustVersion, saveAdjustVersion, type Result } from "./actions";

export type FabricLite = { id: string; name: string; stretch: StretchType | null; stretchX: number | null };

/** 여러 개 고르는 칩 */
function MultiChips<T extends string>({ value, onChange, options }: { value: T[] | undefined; onChange: (v: T[]) => void; options: { value: T; label: string }[] }) {
  const cur = value ?? [];
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = cur.includes(o.value);
        return (
          <button
            type="button"
            key={o.value}
            aria-pressed={on}
            onClick={() => onChange(on ? cur.filter((x) => x !== o.value) : [...cur, o.value])}
            className={cx(
              "h-8 rounded-lg border px-3 text-[13px] font-medium transition-colors",
              on ? "border-primary bg-primary-soft text-ink" : "border-line-strong bg-surface text-ink-soft hover:border-muted hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function RuleForm({ rule, ruleset, onChange, onRemove }: { rule: AdjustRule; ruleset: RuleSet; onChange: (r: AdjustRule) => void; onRemove: () => void }) {
  const opts = useMemo(() => targetOptions(ruleset), [ruleset]);
  const set = (p: Partial<AdjustRule>) => onChange({ ...rule, ...p });
  const when = (p: Partial<AdjustRule["when"]>) => onChange({ ...rule, when: { ...rule.when, ...p } });
  return (
    <div className="space-y-6 border-t border-line pb-6 pt-6">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
        <Field label="규칙 이름">
          <Input value={rule.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="칩 이름" hint="예: 수컷, 장모">
          <Input value={rule.tag} onChange={(e) => set({ tag: e.target.value })} maxLength={12} />
        </Field>
      </div>
      <Field label="적용 이유" hint="주문 상세 칩에 마우스를 올리면 보이고, 작업자가 왜 바뀌었는지 이해하는 데 씁니다">
        <Input value={rule.reason} onChange={(e) => set({ reason: e.target.value })} />
      </Field>

      <div>
        <p className="mb-2 text-[13px] font-medium text-ink-soft">조건 (모두 만족할 때 적용)</p>
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <Field label="성별">
            <MultiChips<Sex> value={rule.when.sex} onChange={(v) => when({ sex: v })} options={(["m", "f"] as Sex[]).map((s) => ({ value: s, label: SEX_LABEL[s] }))} />
          </Field>
          <Field label="모질">
            <MultiChips<Coat> value={rule.when.coats} onChange={(v) => when({ coats: v })} options={(["short", "long", "double"] as Coat[]).map((c) => ({ value: c, label: COAT_LABEL_ADJ[c] }))} />
          </Field>
          <Field label="체형 유형" hint="견종 DB의 체형 값과 부분 일치">
            <MultiChips<string> value={rule.when.bodyTypes} onChange={(v) => when({ bodyTypes: v })} options={BODY_TYPES.map((b) => ({ value: b, label: b }))} />
          </Field>
          <Field label="원단 신축">
            <MultiChips<StretchType> value={rule.when.stretch} onChange={(v) => when({ stretch: v })} options={(Object.keys(STRETCH_LABEL) as StretchType[]).map((s) => ({ value: s, label: STRETCH_LABEL[s] }))} />
          </Field>
          <Field label="견종" hint="쉼표로 구분 (예: 비숑, 푸들)">
            <Input value={(rule.when.breeds ?? []).join(", ")} onChange={(e) => when({ breeds: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
          </Field>
          <Field label="가로 신축률 이상" hint="비우면 조건 없음 · 고신축 판정용">
            <NumInput
              unit="%"
              value={rule.when.minStretchPct ?? ""}
              onChange={(e) => when({ minStretchPct: e.target.value === "" ? undefined : Number(e.target.value) })}
            />
          </Field>
        </div>
      </div>

      <div>
        <p className="mb-2 text-[13px] font-medium text-ink-soft">효과</p>
        <div className="space-y-2">
          {rule.effects.map((e, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Select className="min-w-0 flex-1 sm:max-w-sm" value={e.target} onChange={(ev) => set({ effects: rule.effects.map((x, j) => (j === i ? { ...x, target: ev.target.value } : x)) })}>
                {!opts.some((o) => o.value === e.target) && <option value={e.target}>{e.target} (공식에 없음)</option>}
                {opts.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
              <Select className="w-28" value={e.op} onChange={(ev) => set({ effects: rule.effects.map((x, j) => (j === i ? { ...x, op: ev.target.value as "add" | "mul" } : x)) })}>
                <option value="add">더하기 cm</option>
                <option value="mul">곱하기 ×</option>
              </Select>
              <div className="w-28">
                <NumInput
                  unit={e.op === "add" ? "cm" : "×"}
                  step="0.1"
                  min={undefined}
                  value={Number.isFinite(e.value) ? e.value : ""}
                  onChange={(ev) => set({ effects: rule.effects.map((x, j) => (j === i ? { ...x, value: ev.target.value === "" ? NaN : Number(ev.target.value) } : x)) })}
                />
              </div>
              <Button type="button" size="sm" variant="ghost" aria-label="효과 삭제" onClick={() => set({ effects: rule.effects.filter((_, j) => j !== i) })}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="ghost" onClick={() => set({ effects: [...rule.effects, { target: "C", op: "add", value: 1 }] })}>
            <Plus className="size-4" aria-hidden />
            효과 추가
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={rule.needsReview} onChange={(e) => set({ needsReview: e.target.checked })} className="size-4 accent-[var(--color-primary)]" />
          확인 필요 (가안값)
        </label>
        <Button type="button" size="sm" variant="danger" className="ml-auto" onClick={onRemove}>
          규칙 삭제
        </Button>
      </div>
    </div>
  );
}

const SAMPLE_BODY = { N: 30, C: 42, B: 37 };

export function AdjustEditor({
  baseId,
  baseVersion,
  activeVersion,
  initial,
  ruleset,
  fabrics,
}: {
  baseId: string | null;
  baseVersion: number;
  activeVersion: number;
  initial: AdjustRuleSet;
  ruleset: RuleSet;
  fabrics: FabricLite[];
}) {
  const [rules, setRules] = useState<AdjustRule[]>(initial.rules);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [res, setRes] = useState<Result>({});
  const [pending, start] = useTransition();

  // 미리보기 조건
  const [body, setBody] = useState({ N: String(SAMPLE_BODY.N), C: String(SAMPLE_BODY.C), B: String(SAMPLE_BODY.B) });
  const [sex, setSex] = useState<Sex | null>("m");
  const [coat, setCoat] = useState<Coat | null>("long");
  const [bodyType, setBodyType] = useState("표준");
  const [fabricId, setFabricId] = useState(fabrics.find((f) => f.stretch === "none")?.id ?? "");
  const fabric = fabrics.find((f) => f.id === fabricId) ?? null;
  const ctx: AdjustContext = { sex, coat, bodyType, fabric: fabric ? { stretchType: fabric.stretch, stretchX: fabric.stretchX } : null };
  const preview = useMemo(() => {
    const b = { N: Number(body.N), C: Number(body.C), B: Number(body.B) };
    if (![b.N, b.C, b.B].every((v) => Number.isFinite(v) && v > 0)) return null;
    try {
      return applyAdjust(b, ctx, { rules }, { ruleset });
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body, rules, sex, coat, bodyType, fabricId, ruleset]);

  const update = (id: string, r: AdjustRule) => {
    setRes({});
    setRules((rs) => rs.map((x) => (x.id === id ? r : x)));
  };
  const add = () => {
    const id = `rule-${Date.now().toString(36)}`;
    setRules((rs) => [...rs, { id, name: "새 규칙", tag: "새 규칙", when: { sex: ["m"] }, effects: [{ target: "C", op: "add", value: 1 }], reason: "", enabled: true, needsReview: true }]);
    setOpen(id);
  };
  const save = (act: boolean) =>
    start(async () => {
      setRes(await saveAdjustVersion({ rules: { rules }, note, activate: act, baseId }));
    });

  const reviewCount = rules.filter((r) => r.needsReview).length;

  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <p className="text-[13px] text-muted">
            v{baseVersion} 기준 편집 · 규칙 {rules.length}개{reviewCount > 0 && ` · 확인 필요 ${reviewCount}개`}
          </p>
          <Button size="sm" variant="secondary" onClick={add}>
            <Plus className="size-4" aria-hidden />
            규칙 추가
          </Button>
        </div>
        <ul className="border-b border-line">
          {rules.map((r) => {
            const isOpen = open === r.id;
            return (
              <li key={r.id} className="border-t border-line">
                <div className="flex flex-wrap items-center gap-4 py-3">
                  <label className="flex items-center" title={r.enabled ? "켜짐 — 끄기" : "꺼짐 — 켜기"}>
                    <input
                      type="checkbox"
                      checked={r.enabled}
                      onChange={(e) => update(r.id, { ...r, enabled: e.target.checked })}
                      className="size-4 accent-[var(--color-primary)]"
                      aria-label={`${r.name} 사용`}
                    />
                  </label>
                  <div className={cx("min-w-0 flex-1", !r.enabled && "opacity-50")}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{r.name}</span>
                      {r.needsReview && <ReviewBadge />}
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {condText(r.when)} <ArrowRight className="mx-1 inline size-3" aria-hidden /> <span className="text-ink-soft">{chipText(r)}</span>
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen}>
                    {isOpen ? "닫기" : "수정"}
                    <ChevronDown className={cx("size-4 transition-transform", isOpen && "rotate-180")} aria-hidden />
                  </Button>
                </div>
                {isOpen && (
                  <RuleForm
                    rule={r}
                    ruleset={ruleset}
                    onChange={(x) => update(r.id, x)}
                    onRemove={() => {
                      setRules((rs) => rs.filter((x) => x.id !== r.id));
                      setOpen(null);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>

        <div className="mt-8 flex flex-wrap items-end gap-4">
          <Field label="변경 메모" className="min-w-60 flex-1">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="예: 수컷 배판 −2cm 대표님 확정" />
          </Field>
          <Button variant="secondary" disabled={pending} onClick={() => save(false)}>
            새 버전으로 저장
          </Button>
          <Button disabled={pending} onClick={() => save(true)}>
            {pending ? "저장 중…" : "저장하고 적용"}
          </Button>
        </div>
        <ErrorText>{res.error}</ErrorText>
        {res.ok && (
          <p className="mt-2 text-[13px] font-medium text-ok" role="status">
            {res.ok}
          </p>
        )}
        <p className="mt-2 text-xs text-muted">현재 적용 중 v{activeVersion}. 이미 만든 주문은 생성 당시 버전을 그대로 씁니다.</p>
      </div>

      {/* 미리보기 — 샘플 치수에 적용했을 때 */}
      <aside className="min-w-0 xl:border-l xl:border-line xl:pl-8">
        <h3 className="text-sm font-semibold">미리보기</h3>
        <p className="mt-1 text-[13px] text-muted">샘플 치수에 지금 편집 중인 규칙을 적용한 결과</p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {(["N", "C", "B"] as const).map((k) => (
            <Field key={k} label={k === "N" ? "목 N" : k === "C" ? "가슴 C" : "등 B"}>
              <NumInput value={body[k]} onChange={(e) => setBody({ ...body, [k]: e.target.value })} />
            </Field>
          ))}
        </div>
        <div className="mt-4 space-y-4">
          <Field label="성별">
            <Chips value={sex} onChange={setSex} options={(["m", "f"] as Sex[]).map((s) => ({ value: s, label: SEX_LABEL[s] }))} />
          </Field>
          <Field label="모질">
            <Chips value={coat} onChange={setCoat} options={(["short", "long", "double"] as Coat[]).map((c) => ({ value: c, label: COAT_LABEL_ADJ[c] }))} />
          </Field>
          <Field label="체형">
            <Select value={bodyType} onChange={(e) => setBodyType(e.target.value)}>
              {BODY_TYPES.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </Select>
          </Field>
          <Field label="원단">
            <Select value={fabricId} onChange={(e) => setFabricId(e.target.value)}>
              <option value="">선택 안 함</option>
              {fabrics.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} — {f.stretch ? STRETCH_LABEL[f.stretch] : "-"}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {preview && (
          <div className="mt-6">
            <div className="flex flex-wrap gap-2">
              {preview.applied.length ? (
                preview.applied.map((a) => <AdjustChip key={a.ruleId} chip={a.chip} reason={a.reason} review={a.needsReview} />)
              ) : (
                <span className="text-[13px] text-muted">적용되는 규칙 없음</span>
              )}
            </div>
            {preview.changedKeys.length > 0 && (
              <table className="mt-4 w-full text-[13px]">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="pb-2 font-medium">항목</th>
                    <th className="pb-2 text-right font-medium">보정 전</th>
                    <th className="pb-2 text-right font-medium">보정 후</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {preview.changedKeys.map((k) => (
                    <tr key={k} className="border-t border-line">
                      <td className="py-2 pr-2 text-ink-soft">{targetLabel(k, ruleset)}</td>
                      <td className="py-2 text-right text-muted">{preview.before[k].toFixed(2)}</td>
                      <td className="py-2 text-right font-semibold">{preview.after[k].toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

export function ActivateAdjustButton({ id, version }: { id: string; version: number }) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<Result>({});
  return (
    <div>
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onClick={() => {
          if (confirm(`보정 규칙 v${version}을 적용할까요? 새 주문부터 이 버전을 사용합니다.`)) start(async () => setRes(await activateAdjustVersion(id)));
        }}
      >
        {pending ? "적용 중…" : "이 버전 적용"}
      </Button>
      <ErrorText>{res.error}</ErrorText>
    </div>
  );
}
