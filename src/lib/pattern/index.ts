import { DEFAULT_RULESET, nearestSize, type BodyInput, type RuleSet } from "../sizing";
import { applyAdjust, type AdjustContext, type AdjustResult, type AdjustRuleSet } from "../adjust";
import { DEFAULT_SEAMS, layoutSheet, toSVG, type Block, type SeamConfig, type SheetMeta } from "./render";
import { DEFAULT_PATTERN_PARAMS, draftTshirt, type ForelegType, type PatternParams } from "./tshirt";

export * from "./render";
export * from "./tshirt";

export type Design = "tshirt" | "semicrop" | "crop" | "allinone";
export const DESIGN_LABEL: Record<Design, string> = {
  tshirt: "티셔츠",
  semicrop: "세미크롭",
  crop: "크롭",
  allinone: "올인원",
};
/** 현재 도면 생성이 가능한 디자인 (크롭·세미크롭은 티셔츠 길이 변형으로 임시 지원, 올인원은 P2) */
export const SUPPORTED_DESIGNS: Design[] = ["tshirt", "semicrop", "crop"];

export type PatternJob = {
  body: BodyInput;
  design: Design;
  foreleg?: ForelegType;
  meta: SheetMeta;
  seams?: SeamConfig;
  ruleset?: RuleSet;
  params?: PatternParams;
  /** 2-2 보정 규칙 — 없으면 엑셀 계산값 그대로 */
  adjust?: { set: AdjustRuleSet | null; ctx: AdjustContext };
};

const lengthOf = (d: Design) => (d === "tshirt" ? "full" : (d as "semicrop" | "crop"));

/** 엑셀 계산 → 보정 규칙 → 패턴 생성. computed 는 보정 후 값 (패턴 입력) */
export function buildBlock(job: PatternJob): Block & { computed: Record<string, number>; adjust: AdjustResult } {
  if (!SUPPORTED_DESIGNS.includes(job.design)) throw new Error(`${DESIGN_LABEL[job.design]} 패턴은 아직 지원하지 않습니다 (P2).`);
  const adjust = applyAdjust(job.body, job.adjust?.ctx ?? {}, job.adjust?.set ?? null, {
    ruleset: job.ruleset ?? DEFAULT_RULESET,
    params: job.params ?? DEFAULT_PATTERN_PARAMS,
  });
  const draft = draftTshirt(adjust.after, { params: adjust.params, foreleg: job.foreleg, length: lengthOf(job.design) });
  const near = nearestSize(job.body).row.size;
  const meta: SheetMeta = {
    design: DESIGN_LABEL[job.design],
    sizeNote: `목 ${job.body.N} · 가슴 ${job.body.C} · 등길이 ${job.body.B} cm  (가까운 기성 사이즈 ${near})`,
    adjustNote: adjust.applied.length ? `적용된 보정: ${adjust.applied.map((a) => a.chip).join(" / ")}` : undefined,
    ...job.meta,
  };
  return { meta, draft, seams: job.seams ?? DEFAULT_SEAMS, computed: adjust.after, adjust };
}

/** 보정 전 도면 (겹쳐 보기용) */
export function buildBeforeDraft(job: PatternJob, adjust: AdjustResult) {
  return draftTshirt(adjust.before, { params: adjust.paramsBefore, foreleg: job.foreleg, length: lengthOf(job.design) });
}

export function patternSVG(jobs: PatternJob[], opts: { showDims?: boolean } = {}) {
  const sheet = layoutSheet(jobs.map(buildBlock), opts);
  return { ...sheet, svg: toSVG(sheet.prims, sheet.width, sheet.height) };
}
