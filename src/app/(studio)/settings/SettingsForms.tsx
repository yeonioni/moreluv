"use client";
import { useState, useTransition } from "react";
import { Button, ErrorText, Field, Note, NumInput } from "@/components/ui";
import { DEFAULT_SEAMS, EDGE_LABEL, type SeamConfig } from "@/lib/pattern";
import { DEFAULT_CONFIG, PART_LABEL, PARTS, type Coat, type ValidationConfig } from "@/lib/validation";
import { COAT_LABEL } from "@/lib/types";
import { activateRuleVersion, resetValidationConfig, saveFitConfig, saveSeams, saveValidationConfig, type Result } from "./actions";

function useRun() {
  const [res, setRes] = useState<Result>({});
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Result>) => start(async () => setRes(await fn()));
  const msg = (
    <>
      <ErrorText>{res.error}</ErrorText>
      {res.ok && (
        <p className="mt-2 text-[13px] font-medium text-ok" role="status">
          {res.ok}
        </p>
      )}
    </>
  );
  return { run, pending, msg, clear: () => setRes({}) };
}

export function ActivateButton({ id, version }: { id: string; version: number }) {
  const { run, pending, msg } = useRun();
  return (
    <div>
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onClick={() => {
          if (confirm(`v${version} 공식을 적용할까요? 새 주문부터 이 버전을 사용합니다.`)) run(() => activateRuleVersion(id));
        }}
      >
        {pending ? "적용 중…" : "이 버전 적용"}
      </Button>
      {msg}
    </div>
  );
}

const SEAM_KEYS = Object.keys(DEFAULT_SEAMS) as (keyof SeamConfig)[];

export function SeamsForm({ initial }: { initial: SeamConfig }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(SEAM_KEYS.map((k) => [k, String(initial[k] ?? DEFAULT_SEAMS[k])])));
  const { run, pending, msg, clear } = useRun();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveSeams(Object.fromEntries(SEAM_KEYS.map((k) => [k, Number(v[k])])) as SeamConfig));
      }}
      className="space-y-6"
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {SEAM_KEYS.map((k) => (
          <Field key={k} label={EDGE_LABEL[k]}>
            <NumInput
              value={v[k]}
              max={5}
              onChange={(e) => {
                clear();
                setV((x) => ({ ...x, [k]: e.target.value }));
              }}
              required
            />
          </Field>
        ))}
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "저장 중…" : "시접 저장"}
      </Button>
      {msg}
    </form>
  );
}

type Draft = {
  warnZ: string;
  remeasureZ: string;
  minSamples: string;
  minSexSamples: string;
  sdFloorPct: string;
  sdFloorCm: string;
  ratioMarginPct: string;
  sizeGapWarn: string;
  cn0: string;
  cn1: string;
  bc0: string;
  bc1: string;
  coat: Record<Coat, Record<string, string>>;
};

const COATS: Coat[] = ["short", "long", "double"];
const pctStr = (v: number) => String(Math.round(v * 1000) / 10);

function toDraft(c: ValidationConfig): Draft {
  return {
    warnZ: String(c.warnZ),
    remeasureZ: String(c.remeasureZ),
    minSamples: String(c.minSamples),
    minSexSamples: String(c.minSexSamples ?? DEFAULT_CONFIG.minSexSamples),
    sdFloorPct: pctStr(c.sdFloorPct),
    sdFloorCm: String(c.sdFloorCm),
    ratioMarginPct: pctStr(c.ratioMarginPct),
    sizeGapWarn: String(c.sizeGapWarn),
    cn0: String(c.globalRatio.chestNeck[0]),
    cn1: String(c.globalRatio.chestNeck[1]),
    bc0: String(c.globalRatio.backChest[0]),
    bc1: String(c.globalRatio.backChest[1]),
    coat: Object.fromEntries(COATS.map((co) => [co, Object.fromEntries(PARTS.map((p) => [p, String(c.coatAdjust?.[co]?.[p] ?? 0)]))])) as Draft["coat"],
  };
}

function fromDraft(d: Draft): ValidationConfig {
  const n = (s: string) => (s.trim() === "" ? NaN : Number(s));
  return {
    warnZ: n(d.warnZ),
    remeasureZ: n(d.remeasureZ),
    minSamples: n(d.minSamples),
    minSexSamples: n(d.minSexSamples),
    sdFloorPct: n(d.sdFloorPct) / 100,
    sdFloorCm: n(d.sdFloorCm),
    ratioMarginPct: n(d.ratioMarginPct) / 100,
    sizeGapWarn: n(d.sizeGapWarn),
    globalRatio: { chestNeck: [n(d.cn0), n(d.cn1)], backChest: [n(d.bc0), n(d.bc1)] },
    coatAdjust: Object.fromEntries(COATS.map((co) => [co, Object.fromEntries(PARTS.map((p) => [p, Number(d.coat[co][p] || 0)]))])) as ValidationConfig["coatAdjust"],
  };
}

export function ValidationForm({ initial }: { initial: ValidationConfig }) {
  const [d, setD] = useState<Draft>(() => toDraft(initial));
  const { run, pending, msg, clear } = useRun();
  const set = (k: keyof Omit<Draft, "coat">) => (e: React.ChangeEvent<HTMLInputElement>) => {
    clear();
    setD((x) => ({ ...x, [k]: e.target.value }));
  };
  const num = (k: keyof Omit<Draft, "coat">, label: string, unit: string, hint?: string, step = "0.1") => (
    <Field label={label} hint={hint}>
      <NumInput value={d[k]} onChange={set(k)} unit={unit} step={step} required />
    </Field>
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveValidationConfig(fromDraft(d)));
      }}
      className="space-y-8"
    >
      <div>
        <h3 className="mb-4 text-[13px] font-semibold text-ink-soft">판정 기준</h3>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {num("warnZ", "주의 |z| 이상", "z", `기본 ${DEFAULT_CONFIG.warnZ}`)}
          {num("remeasureZ", "재측정 |z| 이상", "z", `기본 ${DEFAULT_CONFIG.remeasureZ}`)}
          {num("minSamples", "견종 통계 최소 표본", "건", `이보다 적으면 사이즈표로 대체 · 기본 ${DEFAULT_CONFIG.minSamples}`, "1")}
          {num("minSexSamples", "같은 성별 비교 최소 표본", "건", `이보다 적으면 성별 구분 없이 비교 · 기본 ${DEFAULT_CONFIG.minSexSamples}`, "1")}
          {num("sizeGapWarn", "체중-사이즈 차이 경고", "단계", `기본 ${DEFAULT_CONFIG.sizeGapWarn}`, "1")}
          {num("sdFloorPct", "표준편차 하한 (평균 대비)", "%", "표본이 적을 때 과민 판정 방지")}
          {num("sdFloorCm", "표준편차 하한", "cm")}
          {num("ratioMarginPct", "비율 경계(주의) 폭", "%", "범위 폭 대비")}
        </div>
      </div>
      <div>
        <h3 className="text-[13px] font-semibold text-ink-soft">전체 견종 공통 비율 범위</h3>
        <p className="mt-1 mb-4 text-xs text-muted">견종 데이터가 부족할 때 사용 · 벗어나면 재측정</p>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {num("cn0", "가슴/목 최소", "배", undefined, "0.01")}
          {num("cn1", "가슴/목 최대", "배", undefined, "0.01")}
          {num("bc0", "등길이/가슴 최소", "배", undefined, "0.01")}
          {num("bc1", "등길이/가슴 최대", "배", undefined, "0.01")}
        </div>
      </div>
      <div>
        <h3 className="text-[13px] font-semibold text-ink-soft">모질 보정</h3>
        <p className="mt-1 mb-4 text-xs text-muted">측정값에서 빼는 cm</p>
        <Note className="mb-4 max-w-2xl text-[13px] text-ink-soft">
          <span className="font-medium text-warn">기준 확인 전(Q5)</span> — 기본값은 모두 0입니다. 장모·이중모를 털 포함으로 쟀을 때 빼 줄 값을 입력하세요.
        </Note>
        <div className="overflow-x-auto">
          <table className="text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 pr-4 font-medium">모질</th>
                {PARTS.map((p) => (
                  <th key={p} className="px-2 pb-2 font-medium">
                    {PART_LABEL[p]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COATS.map((co) => (
                <tr key={co}>
                  <td className="py-1 pr-4 font-medium text-ink-soft">{COAT_LABEL[co]}</td>
                  {PARTS.map((p) => (
                    <td key={p} className="px-2 py-1">
                      <NumInput
                        value={d.coat[co][p]}
                        min={-10}
                        max={10}
                        className="w-32"
                        onChange={(e) => {
                          clear();
                          const v = e.target.value;
                          setD((x) => ({ ...x, coat: { ...x.coat, [co]: { ...x.coat[co], [p]: v } } }));
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line pt-6">
        <Button type="submit" disabled={pending}>
          {pending ? "저장 중…" : "검증 기준 저장"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            if (!confirm("검증 기준을 기본값으로 되돌릴까요?")) return;
            setD(toDraft(DEFAULT_CONFIG));
            run(resetValidationConfig);
          }}
        >
          기본값으로 되돌리기
        </Button>
      </div>
      {msg}
    </form>
  );
}

export function FitConfigForm({ initial, enabled, model }: { initial: number; enabled: boolean; model: string }) {
  const [v, setV] = useState(String(initial));
  const { run, pending, msg, clear } = useRun();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveFitConfig(Number(v)));
      }}
      className="flex flex-wrap items-end gap-4"
    >
      <Field label="주문당 생성 횟수" hint="같은 사진·디자인·원단으로 다시 만들면 저장된 이미지를 써서 횟수가 줄지 않아요">
        <NumInput
          unit="회"
          step="1"
          value={v}
          onChange={(e) => {
            clear();
            setV(e.target.value);
          }}
          className="w-32"
        />
      </Field>
      <Button type="submit" disabled={pending}>
        저장
      </Button>
      <p className="w-full text-xs text-muted">{enabled ? `이미지 모델 ${model} (OPENAI_IMAGE_MODEL)` : "OPENAI_API_KEY가 없어 가상 피팅 버튼이 숨겨져 있습니다."}</p>
      {msg}
    </form>
  );
}
