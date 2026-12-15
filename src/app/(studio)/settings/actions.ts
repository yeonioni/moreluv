"use server";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/server/supabase";
import { requireStaff } from "@/lib/server/session";
import { putSetting } from "@/lib/server/repo";
import { checkRuleSet, computeSizes, SIZE_CHART, type RuleSet } from "@/lib/sizing";
import { DEFAULT_PATTERN_PARAMS, DEFAULT_SEAMS, resolveParams, type PatternParams, type SeamConfig } from "@/lib/pattern";
import { DEFAULT_CONFIG, type Coat, type Part, type ValidationConfig } from "@/lib/validation";

export type Result = { ok?: string; error?: string; id?: string };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function activate(id: string) {
  // 활성 버전은 하나만 (부분 유니크 인덱스) → 먼저 모두 끄고 켠다
  must(await db().from("mlv_size_rules").update({ is_active: false }).eq("is_active", true), "활성 버전 해제");
  must(await db().from("mlv_size_rules").update({ is_active: true }).eq("id", id), "버전 적용");
}

/** 수정한 공식·제도 파라미터를 새 버전으로 저장 (기존 버전은 그대로 → 주문은 생성 당시 버전 유지) */
export async function saveRuleVersion(input: { rules: RuleSet; params: PatternParams; note: string; activate: boolean; baseId: string | null }): Promise<Result> {
  const actor = await requireStaff();
  const rules: RuleSet = {
    tables: input.rules.tables ?? {},
    rules: input.rules.rules.map((r) => ({ ...r, expr: String(r.expr ?? "").trim(), note: r.note?.trim() || undefined })),
  };
  const bad = checkRuleSet(rules);
  if (bad) return { error: `공식 오류: ${bad}` };
  const params = Object.fromEntries(
    (Object.keys(DEFAULT_PATTERN_PARAMS) as (keyof PatternParams)[]).map((k) => [k, String(input.params[k] ?? "").trim() || DEFAULT_PATTERN_PARAMS[k]]),
  ) as PatternParams;
  try {
    for (const s of SIZE_CHART) {
      const v = resolveParams(computeSizes(s, rules), params);
      const nan = Object.entries(v).find(([, x]) => !Number.isFinite(x));
      if (nan) return { error: `제도 파라미터 ${nan[0]} 값이 ${s.size} 사이즈에서 계산되지 않습니다.` };
    }
  } catch (e) {
    return { error: `제도 파라미터 오류: ${errMsg(e)}` };
  }
  try {
    if (input.baseId) {
      const base = must(await db().from("mlv_size_rules").select("rules, pattern_params").eq("id", input.baseId).maybeSingle(), "기준 버전 조회") as {
        rules: RuleSet;
        pattern_params: PatternParams;
      } | null;
      const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
      const strip = (rs: RuleSet) => rs.rules.map((r) => [r.key, r.expr.trim()]);
      if (base && same(strip(base.rules), strip(rules)) && same({ ...DEFAULT_PATTERN_PARAMS, ...base.pattern_params }, params)) {
        return { error: "기준 버전과 달라진 공식·파라미터가 없습니다." };
      }
    }
    const last = must(await db().from("mlv_size_rules").select("version").order("version", { ascending: false }).limit(1), "버전 조회") as { version: number }[];
    const version = (last[0]?.version ?? 0) + 1;
    const row = must(
      await db()
        .from("mlv_size_rules")
        .insert({ version, rules, pattern_params: params, is_active: false, note: input.note.trim() || null, created_by: actor })
        .select("id")
        .single(),
      "새 버전 저장",
    ) as { id: string };
    if (input.activate) await activate(row.id);
    revalidatePath("/settings");
    return { id: row.id, ok: `v${version} 저장${input.activate ? " · 적용 완료 (새 주문부터 사용)" : " (아직 적용 안 함)"}` };
  } catch (e) {
    return { error: errMsg(e) };
  }
}

export async function activateRuleVersion(id: string): Promise<Result> {
  await requireStaff();
  try {
    await activate(id);
    revalidatePath("/settings");
    return { ok: "적용했습니다. 새 주문부터 이 버전을 사용합니다." };
  } catch (e) {
    return { error: errMsg(e) };
  }
}

const finite = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

export async function saveSeams(seams: SeamConfig): Promise<Result> {
  const actor = await requireStaff();
  const out = {} as SeamConfig;
  for (const k of Object.keys(DEFAULT_SEAMS) as (keyof SeamConfig)[]) {
    const v = Number(seams[k]);
    if (!finite(v, 0, 5)) return { error: "시접은 0~5cm 사이 숫자로 입력해 주세요." };
    out[k] = Math.round(v * 10) / 10;
  }
  try {
    await putSetting("seams", out, actor);
    revalidatePath("/settings");
    return { ok: "시접을 저장했습니다. 다음 패턴 출력부터 적용됩니다." };
  } catch (e) {
    return { error: errMsg(e) };
  }
}

export async function saveValidationConfig(cfg: ValidationConfig): Promise<Result> {
  const actor = await requireStaff();
  const n = (v: unknown) => Number(v);
  const c: ValidationConfig = {
    warnZ: n(cfg.warnZ),
    remeasureZ: n(cfg.remeasureZ),
    minSamples: Math.round(n(cfg.minSamples)),
    minSexSamples: Math.round(n(cfg.minSexSamples ?? DEFAULT_CONFIG.minSexSamples)),
    sdFloorPct: n(cfg.sdFloorPct),
    sdFloorCm: n(cfg.sdFloorCm),
    ratioMarginPct: n(cfg.ratioMarginPct),
    sizeGapWarn: Math.round(n(cfg.sizeGapWarn)),
    globalRatio: {
      chestNeck: [n(cfg.globalRatio?.chestNeck?.[0]), n(cfg.globalRatio?.chestNeck?.[1])],
      backChest: [n(cfg.globalRatio?.backChest?.[0]), n(cfg.globalRatio?.backChest?.[1])],
    },
    coatAdjust: { short: {}, long: {}, double: {} },
  };
  for (const coat of ["short", "long", "double"] as Coat[]) {
    for (const part of ["neck", "chest", "back"] as Part[]) {
      const v = cfg.coatAdjust?.[coat]?.[part];
      if (v == null || (v as unknown) === "") continue;
      const x = n(v);
      if (!finite(x, -10, 10)) return { error: "모질 보정은 -10~10cm 사이로 입력해 주세요." };
      if (x !== 0) c.coatAdjust[coat][part] = x;
    }
  }
  if (!finite(c.warnZ, 0.1, 10) || !finite(c.remeasureZ, 0.1, 10)) return { error: "z 기준은 0.1~10 사이로 입력해 주세요." };
  if (c.warnZ >= c.remeasureZ) return { error: "주의 기준은 재측정 기준보다 작아야 합니다." };
  if (!finite(c.minSamples, 1, 1000) || !finite(c.minSexSamples, 1, 1000)) return { error: "최소 표본 수는 1 이상이어야 합니다." };
  if (!finite(c.sdFloorPct, 0, 0.5) || !finite(c.sdFloorCm, 0, 10) || !finite(c.ratioMarginPct, 0, 0.5)) return { error: "표준편차 하한·경계 폭 값을 확인해 주세요." };
  if (!finite(c.sizeGapWarn, 1, 7)) return { error: "사이즈 단계 차이는 1~7 사이로 입력해 주세요." };
  for (const [lo, hi] of [c.globalRatio.chestNeck, c.globalRatio.backChest]) {
    if (!finite(lo, 0.05, 10) || !finite(hi, 0.05, 10) || lo >= hi) return { error: "공통 비율 범위는 최소 < 최대인 양수로 입력해 주세요." };
  }
  try {
    await putSetting("validation_config", c, actor);
    revalidatePath("/settings");
    return { ok: "검증 기준을 저장했습니다. 다음 검증부터 적용됩니다." };
  } catch (e) {
    return { error: errMsg(e) };
  }
}

export async function resetValidationConfig(): Promise<Result> {
  return saveValidationConfig(DEFAULT_CONFIG);
}

/** 1-3 가상 피팅 주문당 생성 횟수 */
export async function saveFitConfig(maxPerOrder: number): Promise<Result> {
  const actor = await requireStaff();
  const n = Math.round(Number(maxPerOrder));
  if (!finite(n, 0, 20)) return { error: "생성 횟수는 0~20 사이로 입력해 주세요." };
  try {
    await putSetting("fit_preview", { maxPerOrder: n }, actor);
    revalidatePath("/settings");
    return { ok: `주문당 ${n}회로 저장했습니다.` };
  } catch (e) {
    return { error: errMsg(e) };
  }
}
