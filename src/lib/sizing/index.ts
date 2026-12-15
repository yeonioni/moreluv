import { evaluate, parse, refs, type Node } from "./expr";
import { DEFAULT_RULESET, SIZE_CHART, type RuleSet, type SizeRow } from "./rules";

export * from "./rules";

export type BodyInput = { N: number; C: number; B: number };
export type Computed = Record<string, number>;

const INPUT_KEYS = ["N", "C", "B"] as const;

/** 룰 간 의존 순서대로 정렬 (순환 참조는 오류). */
function order(ruleset: RuleSet): { key: string; node: Node }[] {
  const parsed = new Map(ruleset.rules.map((r) => [r.key, parse(r.expr)]));
  const done = new Set<string>(INPUT_KEYS);
  const visiting = new Set<string>();
  const out: { key: string; node: Node }[] = [];
  const visit = (k: string) => {
    if (done.has(k)) return;
    const node = parsed.get(k);
    if (!node) throw new Error(`정의되지 않은 항목을 참조합니다: ${k}`);
    if (visiting.has(k)) throw new Error(`공식이 서로 순환 참조합니다: ${k}`);
    visiting.add(k);
    refs(node).forEach(visit);
    visiting.delete(k);
    done.add(k);
    out.push({ key: k, node });
  };
  ruleset.rules.forEach((r) => visit(r.key));
  return out;
}

/** 룰 테이블 검증. 문제 없으면 null, 있으면 오류 메시지. (관리자 공식 저장 전 확인용) */
export function checkRuleSet(ruleset: RuleSet): string | null {
  try {
    const keys = new Set<string>();
    for (const r of ruleset.rules) {
      if (!/^[a-z][a-z0-9_]*$/.test(r.key)) return `키 형식 오류: ${r.key}`;
      if (keys.has(r.key)) return `중복 키: ${r.key}`;
      keys.add(r.key);
    }
    computeSizes({ N: 22, C: 33, B: 24 }, ruleset);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** 실측 3값 → 패턴 치수 전체 */
export function computeSizes(input: BodyInput, ruleset: RuleSet = DEFAULT_RULESET): Computed {
  const vars: Record<string, number> = { N: input.N, C: input.C, B: input.B };
  for (const { key, node } of order(ruleset)) {
    vars[key] = evaluate(node, { vars, tables: ruleset.tables });
  }
  return vars;
}

/** 가장 가까운 기성 사이즈 (가슴 가중치 2, 목·등길이 1 — 상대 오차 기준) */
export function nearestSize(input: BodyInput, chart: SizeRow[] = SIZE_CHART): { row: SizeRow; index: number } {
  let best = 0;
  let bestD = Infinity;
  chart.forEach((r, i) => {
    const d =
      2 * Math.abs(input.C - r.C) / r.C + Math.abs(input.N - r.N) / r.N + Math.abs(input.B - r.B) / r.B;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return { row: chart[best], index: best };
}

/** 체중으로 추정되는 기성 사이즈 */
export function sizeByWeight(weightKg: number, chart: SizeRow[] = SIZE_CHART): { row: SizeRow; index: number } {
  const i = chart.findIndex((r) => weightKg >= r.weight[0] && weightKg < r.weight[1]);
  const index = i >= 0 ? i : weightKg < chart[0].weight[0] ? 0 : chart.length - 1;
  return { row: chart[index], index };
}
