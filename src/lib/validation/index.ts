// F2 실측값 검증 — 숫자 판정은 전부 여기(통계 로직)에서. LLM은 결과 설명만 만든다.
import { nearestSize, sizeByWeight, SIZE_CHART, type SizeRow } from "../sizing";

export type Part = "neck" | "chest" | "back";
export const PARTS: Part[] = ["neck", "chest", "back"];
export const PART_LABEL: Record<Part, string> = { neck: "목둘레", chest: "가슴둘레", back: "등길이" };

export type Coat = "short" | "long" | "double";
export type Grade = "ok" | "warn" | "remeasure";

export type MeasureInput = {
  weightKg: number;
  neck: number;
  chest: number;
  back: number;
  coat?: Coat | null;
  sex?: "m" | "f" | null;
  /** 2-2 보정 규칙의 모질 털 여유(cm) — '털 포함 측정' 판단 근거 */
  furAllowance?: { neck: number; chest: number; ruleName?: string | null } | null;
};

/** 견종 원천 데이터 1건 (mlv_breed_measurements) */
export type Sample = { weightKg: number; neck: number; chest: number; back: number; sex?: "m" | "f" | null };

export type ValidationConfig = {
  warnZ: number; // |z| 이 이상이면 주의
  remeasureZ: number; // |z| 이 이상이면 재측정
  minSamples: number; // 견종 통계를 쓰기 위한 최소 건수
  minSexSamples: number; // 같은 성별끼리 비교하기 위한 최소 건수 (부족하면 전체 기준)
  sdFloorPct: number; // 표준편차 하한 (평균 대비 비율) — 표본이 적을 때 과민 판정 방지
  sdFloorCm: number;
  ratioMarginPct: number; // 견종 비율 범위 경계(주의) 폭
  sizeGapWarn: number; // 체중 추정 사이즈와 실측 사이즈가 이 단계 이상 벌어지면 경고
  // 전체 견종 공통 비율 범위 (견종 데이터 부족 시 대체 기준)
  globalRatio: { chestNeck: [number, number]; backChest: [number, number] };
  // 모질 보정: 장모·이중모 측정값에서 빼는 cm (Q5 확인 전 0)
  coatAdjust: Record<Coat, Partial<Record<Part, number>>>;
};

export const DEFAULT_CONFIG: ValidationConfig = {
  warnZ: 1.5,
  remeasureZ: 2.5,
  minSamples: 5,
  minSexSamples: 5,
  sdFloorPct: 0.05,
  sdFloorCm: 1,
  ratioMarginPct: 0.05,
  sizeGapWarn: 2,
  // 사이즈표(1.50~1.67, 0.71~0.78)와 발표자료 견종 샘플(푸들~포메 1.40~1.73, 0.48~1.07)을 감싸는 범위
  globalRatio: { chestNeck: [1.25, 2.0], backChest: [0.42, 1.2] },
  coatAdjust: { short: {}, long: {}, double: {} },
};

export type PartResult = {
  part: Part;
  value: number; // 모질 보정 후 값
  raw: number; // 입력값
  mean: number | null;
  sd: number | null;
  z: number | null;
  low: number | null; // 정상 범위 (mean ± warnZ·sd)
  high: number | null;
  grade: Grade;
  reason?: string;
};

export type RatioResult = {
  key: "chestNeck" | "backChest";
  label: string;
  value: number;
  min: number;
  max: number;
  grade: Grade;
  reason?: string;
};

/** 1-2 "AI가 걸러낸 측정 오류" — 어떤 부위가 왜 의심되는지 (규칙·통계로 판정, 문장만 사람이 읽기 좋게) */
export type FindingKind =
  | "neck_head" // 목을 머리 쪽에서 잼
  | "neck_low" // 목을 어깨 아래에서 잼
  | "chest_waist" // 가슴을 허리 쪽에서 잼
  | "chest_loose" // 가슴이 크게 (줄자 느슨)
  | "back_tail" // 등길이를 꼬리 끝까지
  | "back_short" // 등길이를 짧게
  | "fur" // 털 포함 측정
  | "too_big"
  | "too_small"
  | "weight_mismatch";

export type Finding = {
  part: Part | "weight";
  kind: FindingKind;
  grade: Grade;
  title: string; // 예: 목둘레를 머리 쪽(귀 밑)에서 잰 것으로 보여요
  evidence: string; // 예: 가슴/목 비율 1.75 — 견종 범위 1.28~1.52 밖
  suggested?: number;
};

export type ValidationResult = {
  grade: Grade;
  basis: "breed" | "fallback"; // breed = 견종 통계, fallback = 데이터 부족(사이즈표+공통 비율)
  sampleCount: number;
  /** same = 같은 성별끼리 비교, all = 성별 데이터 부족으로 전체 기준, null = 성별 미상 */
  sexBasis?: "same" | "all" | null;
  sexSampleCount?: number;
  findings?: Finding[];
  parts: PartResult[];
  ratios: RatioResult[];
  sizeCheck: { byWeight: string; byBody: string; gap: number; grade: Grade; reason?: string };
  suggested: Partial<Record<Part, number>>; // 재측정·주의 항목의 보정 추천값
  reasons: string[];
  configUsed: { warnZ: number; remeasureZ: number };
};

const worst = (gs: Grade[]): Grade => (gs.includes("remeasure") ? "remeasure" : gs.includes("warn") ? "warn" : "ok");
const round1 = (v: number) => Math.round(v * 10) / 10;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
};

/**
 * 견종 표본을 목표 체중으로 정규화 — 둘레·길이는 체중의 1/3제곱에 비례한다고 보고 스케일.
 * 체중대별 표본이 적어도 같은 견종 전체 데이터를 활용할 수 있다.
 */
export function normalizeSamples(samples: Sample[], weightKg: number): Sample[] {
  return samples
    .filter((s) => s.weightKg > 0)
    .map((s) => {
      const k = Math.cbrt(weightKg / s.weightKg);
      return { weightKg, neck: s.neck * k, chest: s.chest * k, back: s.back * k };
    });
}

/** 견종 통계 (평균·표준편차·비율 범위) — mlv_breed_stats 대체 계산 */
export function breedStats(samples: Sample[], weightKg: number, cfg: ValidationConfig = DEFAULT_CONFIG) {
  // 체중 차이가 너무 큰 표본(±50% 초과)은 체형이 달라질 수 있어 제외
  const near = samples.filter((s) => s.weightKg >= weightKg * 0.5 && s.weightKg <= weightKg * 1.5);
  const norm = normalizeSamples(near, weightKg);
  const stat = (p: Part) => {
    const xs = norm.map((s) => s[p]);
    const m = mean(xs);
    return { mean: m, sd: Math.max(sd(xs), m * cfg.sdFloorPct, cfg.sdFloorCm) };
  };
  const ratio = (f: (s: Sample) => number): [number, number] => {
    const xs = near.map(f);
    const m = mean(xs);
    const s = Math.max(sd(xs), m * 0.04);
    return [m - cfg.remeasureZ * s, m + cfg.remeasureZ * s];
  };
  return {
    n: near.length,
    neck: near.length ? stat("neck") : null,
    chest: near.length ? stat("chest") : null,
    back: near.length ? stat("back") : null,
    chestNeck: near.length ? ratio((s) => s.chest / s.neck) : null,
    backChest: near.length ? ratio((s) => s.back / s.chest) : null,
  };
}

/** 사이즈표로부터 체중 기준 기대값 (데이터 부족 시 보정 추천용) */
function chartExpected(weightKg: number, chart: SizeRow[] = SIZE_CHART): Record<Part, number> {
  const mids = chart.map((r) => ({ w: (r.weight[0] + Math.min(r.weight[1], 25)) / 2, r }));
  const lerp = (p: "N" | "C" | "B") => {
    if (weightKg <= mids[0].w) return mids[0].r[p];
    for (let i = 1; i < mids.length; i++) {
      if (weightKg <= mids[i].w) {
        const a = mids[i - 1];
        const b = mids[i];
        return a.r[p] + ((b.r[p] - a.r[p]) * (weightKg - a.w)) / (b.w - a.w);
      }
    }
    return mids[mids.length - 1].r[p];
  };
  return { neck: lerp("N"), chest: lerp("C"), back: lerp("B") };
}

export function validate(
  input: MeasureInput,
  samples: Sample[],
  cfg: ValidationConfig = DEFAULT_CONFIG,
): ValidationResult {
  const reasons: string[] = [];
  const adj = input.coat ? cfg.coatAdjust[input.coat] ?? {} : {};
  const val: Record<Part, number> = {
    neck: input.neck - (adj.neck ?? 0),
    chest: input.chest - (adj.chest ?? 0),
    back: input.back - (adj.back ?? 0),
  };

  // 성별: 같은 성별 표본이 충분하면 같은 성별끼리, 부족하면 전체로 비교하고 그 사실을 표시
  let pool = samples;
  let sexBasis: "same" | "all" | null = null;
  let sexSampleCount = 0;
  if (input.sex) {
    const same = samples.filter((x) => x.sex === input.sex);
    sexSampleCount = breedStats(same, input.weightKg, cfg).n;
    if (sexSampleCount >= (cfg.minSexSamples ?? 5)) {
      pool = same;
      sexBasis = "same";
    } else sexBasis = "all";
  }
  const st = breedStats(pool, input.weightKg, cfg);
  const basis: "breed" | "fallback" = st.n >= cfg.minSamples ? "breed" : "fallback";
  if (basis === "fallback") {
    reasons.push(
      `견종 데이터 부족(${st.n}건) — 사이즈표와 전체 견종 비율 범위로 대체 검증했습니다.`,
    );
  }

  // 1) 견종 기준 z-score
  const parts: PartResult[] = PARTS.map((part) => {
    const s = basis === "breed" ? st[part] : null;
    if (!s) {
      return { part, value: val[part], raw: input[part], mean: null, sd: null, z: null, low: null, high: null, grade: "ok" };
    }
    const z = (val[part] - s.mean) / s.sd;
    const az = Math.abs(z);
    const grade: Grade = az >= cfg.remeasureZ ? "remeasure" : az >= cfg.warnZ ? "warn" : "ok";
    let reason: string | undefined;
    if (grade !== "ok") {
      const dir = z > 0 ? "큽니다" : "작습니다";
      reason = `${PART_LABEL[part]}이(가) 같은 견종·체중 평균(${round1(s.mean)}cm)보다 ${round1(Math.abs(val[part] - s.mean))}cm ${dir} (z=${z.toFixed(1)}).`;
      // 모질 힌트: 2-2 털 여유 규칙과 비교해 구체적으로
      if (z > 0 && (input.coat === "long" || input.coat === "double") && part !== "back") {
        const allow = input.furAllowance?.[part] ?? 0;
        const excess = val[part] - s.mean;
        reason +=
          allow > 0
            ? ` 털 여유 규칙(+${allow}cm)의 ${(excess / allow).toFixed(1)}배만큼 커서, 털 위로 재서 커졌을 가능성이 높습니다.`
            : " 털을 포함해서 측정했을 수 있습니다.";
      }
      reasons.push(reason);
    }
    return {
      part,
      value: val[part],
      raw: input[part],
      mean: s.mean,
      sd: s.sd,
      z,
      low: s.mean - cfg.warnZ * s.sd,
      high: s.mean + cfg.warnZ * s.sd,
      grade,
      reason,
    };
  });

  // 2) 비율 검증 — 측정 위치 착오 탐지 (예: 목둘레를 귀 밑에서 재면 가슴/목 비율이 커짐)
  const ratioDefs = [
    {
      key: "chestNeck" as const,
      label: "가슴/목 비율",
      value: val.chest / val.neck,
      range: basis === "breed" && st.chestNeck ? st.chestNeck : cfg.globalRatio.chestNeck,
      hi: "목둘레가 작게(머리 쪽에서) 측정됐거나 가슴둘레가 크게 측정됐을 수 있습니다.",
      lo: "가슴둘레를 허리 쪽에서 재서 작게 나왔거나 목둘레가 크게 측정됐을 수 있습니다.",
    },
    {
      key: "backChest" as const,
      label: "등길이/가슴 비율",
      value: val.back / val.chest,
      range: basis === "breed" && st.backChest ? st.backChest : cfg.globalRatio.backChest,
      hi: "등길이를 꼬리 끝까지(또는 머리부터) 쟀을 수 있습니다.",
      lo: "등길이가 짧게 측정됐을 수 있습니다 — 목 뒤 뼈부터 꼬리 시작점까지인지 확인하세요.",
    },
  ];
  const ratios: RatioResult[] = ratioDefs.map((d) => {
    const [min, max] = d.range;
    const margin = (max - min) * cfg.ratioMarginPct;
    let grade: Grade = "ok";
    let reason: string | undefined;
    if (d.value < min || d.value > max) {
      grade = "remeasure";
      reason = `${d.label} ${d.value.toFixed(2)}이(가) 범위(${min.toFixed(2)}~${max.toFixed(2)})를 벗어났습니다. ${d.value > max ? d.hi : d.lo}`;
    } else if (d.value < min + margin || d.value > max - margin) {
      grade = "warn";
      reason = `${d.label} ${d.value.toFixed(2)}이(가) 범위 경계에 가깝습니다. ${d.value > (min + max) / 2 ? d.hi : d.lo}`;
    }
    if (reason) reasons.push(reason);
    return { key: d.key, label: d.label, value: d.value, min, max, grade, reason };
  });

  // 3) 체중-사이즈 정합성
  const bw = sizeByWeight(input.weightKg);
  const bb = nearestSize({ N: val.neck, C: val.chest, B: val.back });
  const gap = Math.abs(bw.index - bb.index);
  const sizeGrade: Grade = gap >= cfg.sizeGapWarn ? "warn" : "ok";
  const sizeReason =
    sizeGrade === "warn"
      ? `체중(${input.weightKg}kg)으로는 ${bw.row.size}인데 실측값은 ${bb.row.size}에 가깝습니다 (${gap}단계 차이). 체중 또는 측정값을 다시 확인하세요.`
      : undefined;
  if (sizeReason) reasons.push(sizeReason);

  // 4) 보정 추천값 — 문제 없는 부위를 기준으로 견종(또는 사이즈표) 비율로 역산
  const suggested: Partial<Record<Part, number>> = {};
  const badParts = new Set<Part>(parts.filter((p) => p.grade !== "ok").map((p) => p.part));
  const culprits = new Map<RatioResult["key"], Part>();
  ratios.forEach((r) => {
    if (r.grade === "ok") return;
    // 어느 쪽이 틀렸는지: z 가 더 큰 쪽, z 가 없으면 흔한 실수(목·등길이) 쪽
    const pair: [Part, Part] = r.key === "chestNeck" ? ["neck", "chest"] : ["back", "chest"];
    const [a, b] = pair.map((p) => parts.find((x) => x.part === p)!);
    const culprit = a.z != null && b.z != null ? (Math.abs(a.z) >= Math.abs(b.z) ? a.part : b.part) : a.part;
    culprits.set(r.key, culprit);
    badParts.add(culprit);
  });
  const expected =
    basis === "breed"
      ? { neck: st.neck!.mean, chest: st.chest!.mean, back: st.back!.mean }
      : chartExpected(input.weightKg);
  const goodParts = PARTS.filter((p) => !badParts.has(p));
  for (const p of badParts) {
    // 기준 부위: 문제 없는 부위 중 가슴 우선
    const anchor = goodParts.includes("chest") ? "chest" : goodParts[0];
    suggested[p] = round1(anchor ? (val[anchor] * expected[p]) / expected[anchor] : expected[p]);
  }

  const grade = worst([...parts.map((p) => p.grade), ...ratios.map((r) => r.grade), sizeGrade]);
  const findings = buildFindings({ input, val, parts, ratios, culprits, suggested, sizeGrade, sizeReason, bw: bw.row.size, bb: bb.row.size, basis });
  return {
    grade,
    basis,
    sampleCount: st.n,
    sexBasis,
    sexSampleCount,
    findings,
    parts,
    ratios,
    sizeCheck: { byWeight: bw.row.size, byBody: bb.row.size, gap, grade: sizeGrade, reason: sizeReason },
    suggested,
    reasons,
    configUsed: { warnZ: cfg.warnZ, remeasureZ: cfg.remeasureZ },
  };
}

/** 판정 결과 → 부위별 의심 원인 (부위당 하나, 비율 근거 우선) */
function buildFindings(x: {
  input: MeasureInput;
  val: Record<Part, number>;
  parts: PartResult[];
  ratios: RatioResult[];
  culprits: Map<RatioResult["key"], Part>;
  suggested: Partial<Record<Part, number>>;
  sizeGrade: Grade;
  sizeReason?: string;
  bw: string;
  bb: string;
  basis: "breed" | "fallback";
}): Finding[] {
  const out: Finding[] = [];
  const has = (p: Part) => out.some((f) => f.part === p);
  const longCoat = x.input.coat === "long" || x.input.coat === "double";
  const range = (r: RatioResult) => `${r.label} ${r.value.toFixed(2)} — ${x.basis === "breed" ? "견종" : "전체 견종"} 범위 ${r.min.toFixed(2)}~${r.max.toFixed(2)} ${r.grade === "remeasure" ? "밖" : "경계"}`;
  for (const r of x.ratios) {
    if (r.grade === "ok") continue;
    const c = x.culprits.get(r.key)!;
    const high = r.value > (r.min + r.max) / 2;
    let kind: FindingKind;
    let title: string;
    if (r.key === "chestNeck") {
      if (c === "neck") [kind, title] = high ? ["neck_head", "목둘레를 머리 쪽(귀 밑)에서 잰 것으로 보여요"] : ["neck_low", "목둘레를 어깨 아래(가슴 쪽)에서 잰 것으로 보여요"];
      else [kind, title] = high ? ["chest_loose", "가슴둘레가 크게 나왔어요 — 털 위로 재거나 줄자가 느슨했을 수 있어요"] : ["chest_waist", "가슴둘레를 허리(배) 쪽에서 잰 것으로 보여요"];
    } else {
      if (c === "back") [kind, title] = high ? ["back_tail", "등길이를 꼬리 끝까지(또는 머리부터) 잰 것으로 보여요"] : ["back_short", "등길이를 꼬리 시작점 전에서 멈춘 것으로 보여요"];
      else [kind, title] = high ? ["chest_waist", "가슴둘레를 허리(배) 쪽에서 잰 것으로 보여요"] : ["chest_loose", "가슴둘레가 크게 나왔어요 — 털 위로 재거나 줄자가 느슨했을 수 있어요"];
    }
    if (has(c)) continue;
    // 장모·이중모에서 둘레가 크게 나온 쪽이면 '털 포함 측정'이 더 구체적인 원인
    const pr = x.parts.find((q) => q.part === c);
    const bigger = pr?.z != null ? pr.z > 0 : (c === "chest") === high;
    if (longCoat && c !== "back" && bigger && (kind === "chest_loose" || kind === "neck_low")) {
      const allow = x.input.furAllowance?.[c as "neck" | "chest"] ?? 0;
      kind = "fur";
      title = "털을 눌러 재지 않고 털 위로 잰 것으로 보여요";
      out.push({ part: c, kind, grade: r.grade, title, evidence: `${range(r)}${allow > 0 ? ` · 털 여유 규칙 +${allow}cm 기준` : ""}`, suggested: x.suggested[c] });
      continue;
    }
    out.push({ part: c, kind, grade: r.grade, title, evidence: range(r), suggested: x.suggested[c] });
  }
  for (const p of x.parts) {
    if (p.grade === "ok" || has(p.part) || p.mean == null || p.z == null) continue;
    const diff = Math.round((p.value - p.mean) * 10) / 10;
    const ev = `같은 견종·체중 평균 ${p.mean.toFixed(1)}cm보다 ${Math.abs(diff)}cm ${diff > 0 ? "큼" : "작음"} (z=${p.z.toFixed(1)})`;
    if (p.z > 0 && longCoat && p.part !== "back") {
      const allow = x.input.furAllowance?.[p.part as "neck" | "chest"] ?? 0;
      out.push({
        part: p.part,
        kind: "fur",
        grade: p.grade,
        title: "털을 눌러 재지 않고 털 위로 잰 것으로 보여요",
        evidence: allow > 0 ? `${ev} · 털 여유 규칙 +${allow}cm의 ${(diff / allow).toFixed(1)}배` : ev,
        suggested: x.suggested[p.part],
      });
    } else {
      out.push({
        part: p.part,
        kind: p.z > 0 ? "too_big" : "too_small",
        grade: p.grade,
        title: `${PART_LABEL[p.part]}이(가) 같은 견종보다 ${p.z > 0 ? "크게" : "작게"} 나왔어요`,
        evidence: ev,
        suggested: x.suggested[p.part],
      });
    }
  }
  if (x.sizeGrade !== "ok") {
    out.push({ part: "weight", kind: "weight_mismatch", grade: x.sizeGrade, title: "체중과 치수가 서로 맞지 않아요", evidence: `체중 기준 ${x.bw} · 실측 기준 ${x.bb}` });
  }
  return out;
}

/** 1-2 대시보드: 측정 오류 사전 차단 건수 — 재측정이 필요하다고 걸러낸 뒤 실제로 값이 바뀐 주문 수 */
export function countBlockedErrors(
  ms: { order_id: string; created_at: string; neck_cm: number; chest_cm: number; back_cm: number; validations: { grade: Grade; created_at: string }[] }[],
): { blocked: number; flagged: number; orderIds: string[] } {
  const byOrder = new Map<string, typeof ms>();
  for (const m of ms) byOrder.set(m.order_id, [...(byOrder.get(m.order_id) ?? []), m]);
  const ids: string[] = [];
  let flagged = 0;
  for (const [id, list] of byOrder) {
    list.sort((a, b) => a.created_at.localeCompare(b.created_at));
    const i = list.findIndex((m) => m.validations.some((v) => v.grade === "remeasure"));
    if (i < 0) continue;
    flagged++;
    const f = list[i];
    const changed = list.slice(i + 1).some((m) => Number(m.neck_cm) !== Number(f.neck_cm) || Number(m.chest_cm) !== Number(f.chest_cm) || Number(m.back_cm) !== Number(f.back_cm));
    if (changed) ids.push(id);
  }
  return { blocked: ids.length, flagged, orderIds: ids };
}

/** 보호자 마법사에서 부위 하나 입력 즉시 하는 1차 범위 체크 (체중 기준 넓은 범위) */
export function quickRange(part: Part, weightKg: number | null): [number, number] {
  if (!weightKg || weightKg <= 0) {
    return part === "neck" ? [12, 60] : part === "chest" ? [20, 100] : [12, 80];
  }
  const e = chartExpected(weightKg);
  // 견종 편차(불독·닥스훈트 등)를 감안해 ±45%
  return [round1(e[part] * 0.55), round1(e[part] * 1.45)];
}
