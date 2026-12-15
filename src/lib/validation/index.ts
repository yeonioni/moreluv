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
};

/** 견종 원천 데이터 1건 (mlv_breed_measurements) */
export type Sample = { weightKg: number; neck: number; chest: number; back: number };

export type ValidationConfig = {
  warnZ: number; // |z| 이 이상이면 주의
  remeasureZ: number; // |z| 이 이상이면 재측정
  minSamples: number; // 견종 통계를 쓰기 위한 최소 건수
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

export type ValidationResult = {
  grade: Grade;
  basis: "breed" | "fallback"; // breed = 견종 통계, fallback = 데이터 부족(사이즈표+공통 비율)
  sampleCount: number;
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

  const st = breedStats(samples, input.weightKg, cfg);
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
      // 모질 보정 힌트
      if (z > 0 && (input.coat === "long" || input.coat === "double") && part !== "back") {
        reason += " 털을 포함해서 측정했을 수 있습니다.";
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
  ratios.forEach((r) => {
    if (r.grade === "ok") return;
    // 어느 쪽이 틀렸는지: z 가 더 큰 쪽, z 가 없으면 흔한 실수(목·등길이) 쪽
    const pair: [Part, Part] = r.key === "chestNeck" ? ["neck", "chest"] : ["back", "chest"];
    const [a, b] = pair.map((p) => parts.find((x) => x.part === p)!);
    const culprit = a.z != null && b.z != null ? (Math.abs(a.z) >= Math.abs(b.z) ? a.part : b.part) : a.part;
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
  return {
    grade,
    basis,
    sampleCount: st.n,
    parts,
    ratios,
    sizeCheck: { byWeight: bw.row.size, byBody: bb.row.size, gap, grade: sizeGrade, reason: sizeReason },
    suggested,
    reasons,
    configUsed: { warnZ: cfg.warnZ, remeasureZ: cfg.remeasureZ },
  };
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
