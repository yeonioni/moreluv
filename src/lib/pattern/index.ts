import { computeSizes, DEFAULT_RULESET, nearestSize, type BodyInput, type RuleSet } from "../sizing";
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
};

export function buildBlock(job: PatternJob): Block & { computed: Record<string, number> } {
  if (!SUPPORTED_DESIGNS.includes(job.design)) throw new Error(`${DESIGN_LABEL[job.design]} 패턴은 아직 지원하지 않습니다 (P2).`);
  const computed = computeSizes(job.body, job.ruleset ?? DEFAULT_RULESET);
  const draft = draftTshirt(computed, {
    params: job.params ?? DEFAULT_PATTERN_PARAMS,
    foreleg: job.foreleg,
    length: job.design === "tshirt" ? "full" : (job.design as "semicrop" | "crop"),
  });
  const near = nearestSize(job.body).row.size;
  const meta: SheetMeta = {
    design: DESIGN_LABEL[job.design],
    sizeNote: `목 ${job.body.N} · 가슴 ${job.body.C} · 등길이 ${job.body.B} cm  (가까운 기성 사이즈 ${near})`,
    ...job.meta,
  };
  return { meta, draft, seams: job.seams ?? DEFAULT_SEAMS, computed };
}

export function patternSVG(jobs: PatternJob[], opts: { showDims?: boolean } = {}) {
  const sheet = layoutSheet(jobs.map(buildBlock), opts);
  return { ...sheet, svg: toSVG(sheet.prims, sheet.width, sheet.height) };
}
