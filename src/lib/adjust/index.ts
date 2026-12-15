// 2-2 성별·견종·원단 특성 보정 — 대표님 경험을 "조건 + 효과" 규칙으로 옮긴 순수 TS 엔진.
// 적용 순서: 엑셀 계산(sizing) → 보정 규칙(여기) → 패턴 생성(pattern).
// 숫자는 규칙 값으로만 바뀐다 (AI 미사용). 규칙은 DB mlv_adjust_rules 에 버전으로 저장되고, 주문은 적용 당시 버전을 기록한다.
import { computeSizes, DEFAULT_RULESET, type BodyInput, type Computed, type RuleSet } from "../sizing";
import { DEFAULT_PATTERN_PARAMS, type PatternParams } from "../pattern/tshirt";
import type { Coat } from "../validation";

export type Sex = "m" | "f";
/** 원단 신축 유형 (원단 마스터). 고신축은 '신축 + 가로 신축률 기준 이상'으로 표현한다 */
export type StretchType = "stretch" | "low" | "none";
export const STRETCH_LABEL: Record<StretchType, string> = { stretch: "신축", low: "약신축", none: "비신축" };
export const SEX_LABEL: Record<Sex, string> = { m: "수컷", f: "암컷" };
export const COAT_LABEL_ADJ: Record<Coat, string> = { short: "단모", long: "장모", double: "이중모" };

/** 체형 유형 — mlv_breeds.body_type 값과 부분 일치로 비교 (예: "단두·통가슴") */
export const BODY_TYPES = ["표준", "단두·통가슴", "장허리", "단구·이중모"] as const;

export type AdjustCond = {
  sex?: Sex[];
  breeds?: string[]; // 견종 이름 (mlv_breeds.name_ko)
  bodyTypes?: string[]; // 체형 유형 (부분 일치)
  coats?: Coat[];
  stretch?: StretchType[];
  minStretchPct?: number; // 가로 신축률(%) 이 이상일 때만 (고신축 판정)
};

/**
 * target:
 *  - "N" | "C" | "B"         실측 입력 — 엑셀 계산 전에 적용 (파생 치수 전체에 반영)
 *  - 계산 치수 key (예: belly_hem_end) — 엑셀 계산 후 해당 값만 바꿈
 *  - "param:<key>" (예: param:hem_end) — 제도 파라미터(pattern_params) 값에 적용
 */
export type AdjustEffect = { target: string; op: "add" | "mul"; value: number };

export type AdjustRule = {
  id: string;
  name: string; // 관리 화면 이름
  tag: string; // 칩 앞부분 (예: "수컷", "장모")
  when: AdjustCond;
  effects: AdjustEffect[];
  reason: string; // 적용 이유 문구
  enabled: boolean;
  needsReview: boolean; // 대표님 확인 전 가안값 → "확인 필요" 배지
};

export type AdjustRuleSet = { rules: AdjustRule[] };

export type AdjustContext = {
  sex?: Sex | null;
  breed?: string | null;
  bodyType?: string | null;
  coat?: Coat | null;
  fabric?: { name?: string; stretchType?: StretchType | null; stretchX?: number | null } | null;
};

export type Applied = {
  ruleId: string;
  name: string;
  tag: string;
  chip: string; // 예: "수컷 · 배판 밑단 −2cm"
  reason: string;
  needsReview: boolean;
  effects: { target: string; label: string; op: "add" | "mul"; value: number; before: number; after: number }[];
};

export type AdjustResult = {
  bodyBefore: BodyInput;
  bodyAfter: BodyInput;
  before: Computed; // 보정 전 엑셀 계산값
  after: Computed; // 보정 후 (패턴 입력)
  params: PatternParams; // 보정이 반영된 제도 파라미터 (수식)
  paramsBefore: PatternParams;
  applied: Applied[];
  changedKeys: string[];
};

// ───────────────── 라벨 ─────────────────

const INPUT_LABEL: Record<string, string> = { N: "목둘레", C: "가슴둘레", B: "등길이" };
/** 칩에 쓰는 짧은 이름 */
const SHORT: Record<string, string> = {
  N: "목",
  C: "가슴",
  B: "등길이",
  belly_hem_end: "배판 밑단",
  back_neck_w: "등판 목너비",
  belly_neck_w: "배판 목너비",
  armhole_depth: "진동",
  body_base: "몸판",
  tshirt_back: "티셔츠 등길이",
  "param:hem_end": "밑단 끝점",
};

export const INPUT_KEYS = ["N", "C", "B"] as const;
export const isInputKey = (t: string): t is "N" | "C" | "B" => (INPUT_KEYS as readonly string[]).includes(t);
export const isParamKey = (t: string) => t.startsWith("param:");

/** 효과 대상의 사람이 읽는 이름 (공식 룰셋의 label·엑셀 열 사용) */
export function targetLabel(target: string, ruleset: RuleSet = DEFAULT_RULESET): string {
  if (isInputKey(target)) return `${INPUT_LABEL[target]} (${target})`;
  if (isParamKey(target)) return `제도 파라미터 ${target.slice(6)}`;
  const r = ruleset.rules.find((x) => x.key === target);
  return r ? `${r.label}${r.col ? ` (${r.col})` : ""}` : target;
}

/** 효과 대상 후보 (관리 화면 선택지) */
export function targetOptions(ruleset: RuleSet = DEFAULT_RULESET): { value: string; label: string }[] {
  return [
    ...INPUT_KEYS.map((k) => ({ value: k, label: `실측 ${INPUT_LABEL[k]} (${k}) — 계산 전` })),
    ...ruleset.rules.map((r) => ({ value: r.key, label: `${r.col ? `${r.col} ` : ""}${r.label}` })),
    ...(Object.keys(DEFAULT_PATTERN_PARAMS) as (keyof PatternParams)[]).map((k) => ({ value: `param:${k}`, label: `제도 파라미터 ${k}` })),
  ];
}

const fmtNum = (v: number) => String(Math.round(v * 100) / 100).replace("-", "−");
export function effectText(e: AdjustEffect): string {
  const name = SHORT[e.target] ?? (isInputKey(e.target) ? INPUT_LABEL[e.target] : e.target.replace(/^param:/, ""));
  if (e.op === "add") return `${name} ${e.value >= 0 ? "+" : ""}${fmtNum(e.value)}cm`;
  return `${name} ×${fmtNum(e.value)}`;
}
export const chipText = (r: Pick<AdjustRule, "tag" | "effects">) => `${r.tag} · ${r.effects.map(effectText).join(", ")}`;

export function condText(c: AdjustCond): string {
  const parts: string[] = [];
  if (c.sex?.length) parts.push(`성별 ${c.sex.map((s) => SEX_LABEL[s]).join("/")}`);
  if (c.breeds?.length) parts.push(`견종 ${c.breeds.join("/")}`);
  if (c.bodyTypes?.length) parts.push(`체형 ${c.bodyTypes.join("/")}`);
  if (c.coats?.length) parts.push(`모질 ${c.coats.map((x) => COAT_LABEL_ADJ[x]).join("/")}`);
  if (c.stretch?.length) parts.push(`원단 ${c.stretch.map((x) => STRETCH_LABEL[x]).join("/")}`);
  if (c.minStretchPct != null) parts.push(`가로 신축률 ≥ ${c.minStretchPct}%`);
  return parts.join(" · ") || "항상";
}

// ───────────────── 매칭·적용 ─────────────────

/** 조건이 하나도 없으면 매칭 안 함 (실수로 모든 주문에 적용되는 것 방지) */
export function matches(c: AdjustCond, ctx: AdjustContext): boolean {
  const keys = (["sex", "breeds", "bodyTypes", "coats", "stretch"] as const).filter((k) => (c[k]?.length ?? 0) > 0);
  if (!keys.length && c.minStretchPct == null) return false;
  if (c.sex?.length && !(ctx.sex && c.sex.includes(ctx.sex))) return false;
  if (c.breeds?.length && !(ctx.breed && c.breeds.some((b) => b.trim() === ctx.breed!.trim()))) return false;
  if (c.bodyTypes?.length && !(ctx.bodyType && c.bodyTypes.some((t) => t && ctx.bodyType!.includes(t)))) return false;
  if (c.coats?.length && !(ctx.coat && c.coats.includes(ctx.coat))) return false;
  if (c.stretch?.length && !(ctx.fabric?.stretchType && c.stretch.includes(ctx.fabric.stretchType))) return false;
  if (c.minStretchPct != null && !(ctx.fabric?.stretchX != null && ctx.fabric.stretchX >= c.minStretchPct)) return false;
  return true;
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const applyOp = (v: number, e: AdjustEffect) => r4(e.op === "add" ? v + e.value : v * e.value);

/**
 * 실측 3값 → (엑셀 계산) → 보정 → 패턴 입력.
 * 같은 대상에 규칙이 여럿이면 목록 순서대로 차례로 적용한다.
 */
export function applyAdjust(
  body: BodyInput,
  ctx: AdjustContext,
  set: AdjustRuleSet | null | undefined,
  opts: { ruleset?: RuleSet; params?: PatternParams } = {},
): AdjustResult {
  const ruleset = opts.ruleset ?? DEFAULT_RULESET;
  const paramsBefore: PatternParams = { ...DEFAULT_PATTERN_PARAMS, ...(opts.params ?? {}) };
  const before = computeSizes(body, ruleset);
  const active = (set?.rules ?? []).filter((r) => r.enabled && r.effects.length && matches(r.when, ctx));

  // 1) 실측 입력 보정 → 재계산
  const bodyAfter: BodyInput = { ...body };
  const log = new Map<string, Applied>();
  const entry = (r: AdjustRule) => {
    let a = log.get(r.id);
    if (!a) {
      a = { ruleId: r.id, name: r.name, tag: r.tag, chip: chipText(r), reason: r.reason, needsReview: r.needsReview, effects: [] };
      log.set(r.id, a);
    }
    return a;
  };
  for (const r of active) {
    for (const e of r.effects) {
      if (!isInputKey(e.target)) continue;
      const b = bodyAfter[e.target];
      bodyAfter[e.target] = applyOp(b, e);
      entry(r).effects.push({ target: e.target, label: targetLabel(e.target, ruleset), op: e.op, value: e.value, before: b, after: bodyAfter[e.target] });
    }
  }
  const after = computeSizes(bodyAfter, ruleset);

  // 2) 계산 치수 보정 (해당 값만)
  for (const r of active) {
    for (const e of r.effects) {
      if (isInputKey(e.target) || isParamKey(e.target)) continue;
      if (!(e.target in after)) continue; // 공식에 없는 키는 무시 (관리 화면에서 경고)
      const b = after[e.target];
      after[e.target] = applyOp(b, e);
      entry(r).effects.push({ target: e.target, label: targetLabel(e.target, ruleset), op: e.op, value: e.value, before: b, after: after[e.target] });
    }
  }

  // 3) 제도 파라미터 보정 — 수식을 감싸서 (원래식)×k + a
  const params: PatternParams = { ...paramsBefore };
  for (const r of active) {
    for (const e of r.effects) {
      if (!isParamKey(e.target)) continue;
      const k = e.target.slice(6) as keyof PatternParams;
      if (!(k in params)) continue;
      params[k] = e.op === "add" ? `(${params[k]}) + (${e.value})` : `(${params[k]}) * (${e.value})`;
      entry(r).effects.push({ target: e.target, label: targetLabel(e.target, ruleset), op: e.op, value: e.value, before: NaN, after: NaN });
    }
  }

  const changedKeys = Object.keys(after).filter((k) => Math.abs((after[k] ?? 0) - (before[k] ?? 0)) > 1e-9);
  // 규칙 목록 순서대로
  const applied = active.map((r) => log.get(r.id)).filter((a): a is Applied => !!a);
  return { bodyBefore: body, bodyAfter, before, after, params, paramsBefore, applied, changedKeys };
}

/** 규칙 묶음 검증. 문제 없으면 null */
export function checkAdjustSet(set: AdjustRuleSet, ruleset: RuleSet = DEFAULT_RULESET): string | null {
  const ids = new Set<string>();
  const valid = new Set(targetOptions(ruleset).map((o) => o.value));
  for (const r of set.rules) {
    if (!r.id || ids.has(r.id)) return `규칙 id 가 비었거나 중복입니다: ${r.id}`;
    ids.add(r.id);
    if (!r.name?.trim()) return "규칙 이름을 적어 주세요.";
    if (!r.tag?.trim()) return `${r.name}: 칩 이름(예: 수컷)을 적어 주세요.`;
    if (!r.effects.length) return `${r.name}: 효과가 하나 이상 있어야 합니다.`;
    const c = r.when ?? {};
    const hasCond = (["sex", "breeds", "bodyTypes", "coats", "stretch"] as const).some((k) => (c[k]?.length ?? 0) > 0) || c.minStretchPct != null;
    if (!hasCond) return `${r.name}: 조건을 하나 이상 지정해 주세요.`;
    for (const e of r.effects) {
      if (!valid.has(e.target)) return `${r.name}: 알 수 없는 대상 ${e.target}`;
      if (!Number.isFinite(e.value)) return `${r.name}: 값이 숫자가 아닙니다.`;
      if (e.op === "add" && Math.abs(e.value) > 10) return `${r.name}: 더하기는 ±10cm 이내로 입력해 주세요.`;
      if (e.op === "mul" && (e.value < 0.5 || e.value > 1.5)) return `${r.name}: 곱하기는 0.5~1.5 사이로 입력해 주세요.`;
    }
  }
  return null;
}

/** 모질별 털 여유(cm) — 검증(1-2)에서 '털 포함 측정' 판단에 쓴다. 해당 모질 조건의 입력 둘레 더하기 값 */
export function coatAllowance(set: AdjustRuleSet | null | undefined, coat: Coat | null | undefined): { neck: number; chest: number; ruleName: string | null } {
  const out = { neck: 0, chest: 0, ruleName: null as string | null };
  if (!coat || !set) return out;
  for (const r of set.rules) {
    if (!r.enabled || !r.when.coats?.includes(coat)) continue;
    for (const e of r.effects) {
      if (e.op !== "add") continue;
      if (e.target === "N") out.neck += e.value;
      if (e.target === "C") out.chest += e.value;
    }
    if (r.effects.some((e) => e.target === "N" || e.target === "C")) out.ruleName ??= r.name;
  }
  return out;
}

// ───────────────── 초기 규칙 (가안 — 모두 "확인 필요") ─────────────────

export const DEFAULT_ADJUST_RULES: AdjustRuleSet = {
  rules: [
    {
      id: "male-belly",
      name: "수컷 배판 단축",
      tag: "수컷",
      when: { sex: ["m"] },
      effects: [{ target: "belly_hem_end", op: "add", value: -2 }],
      reason: "생식기 부분을 피해 오염·불편을 막기 위해 배판 밑단 끝점(AS)을 짧게",
      enabled: true,
      needsReview: true,
    },
    {
      id: "long-coat",
      name: "장모·이중모 털 여유",
      tag: "장모",
      when: { coats: ["long", "double"] },
      effects: [
        { target: "C", op: "add", value: 1 },
        { target: "N", op: "add", value: 1 },
      ],
      reason: "털 부피만큼 가슴·목 둘레 여유가 필요 (예: 비숑, 포메라니안)",
      enabled: true,
      needsReview: true,
    },
    {
      id: "brachy-chest",
      name: "단두·통가슴 목·진동 여유",
      tag: "통가슴",
      when: { bodyTypes: ["단두·통가슴"] },
      effects: [
        { target: "back_neck_w", op: "add", value: 0.5 },
        { target: "belly_neck_w", op: "add", value: 0.5 },
        { target: "armhole_depth", op: "add", value: 0.5 },
      ],
      reason: "목·가슴이 두꺼워 목너비와 진동에 여유 필요 (예: 불독)",
      enabled: true,
      needsReview: true,
    },
    {
      id: "long-back",
      name: "장허리 등길이 비율",
      tag: "장허리",
      when: { bodyTypes: ["장허리"] },
      effects: [{ target: "B", op: "mul", value: 1.03 }],
      reason: "허리가 길어 기장이 짧아지기 쉬움 (예: 닥스훈트)",
      enabled: true,
      needsReview: true,
    },
    {
      id: "fabric-none",
      name: "비신축 원단 둘레 여유",
      tag: "비신축",
      when: { stretch: ["none"] },
      effects: [
        { target: "C", op: "add", value: 1.5 },
        { target: "N", op: "add", value: 1.5 },
      ],
      reason: "원단이 늘어나지 않아 입고 벗을 여유 필요",
      enabled: true,
      needsReview: true,
    },
    {
      id: "fabric-high",
      name: "고신축 원단 둘레 감소",
      tag: "고신축",
      when: { stretch: ["stretch"], minStretchPct: 30 },
      effects: [
        { target: "C", op: "add", value: -1 },
        { target: "N", op: "add", value: -1 },
      ],
      reason: "원단이 많이 늘어나 입으면 커짐 (가로 신축률 30% 이상)",
      enabled: true,
      needsReview: true,
    },
  ],
};
