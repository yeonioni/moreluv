import { describe, expect, it } from "vitest";
import { checkRuleSet, computeSizes, DEFAULT_RULESET, nearestSize, sizeByWeight, SIZE_CHART } from "..";
import { parse, evaluate } from "../expr";
import sheet from "./excel-sheet1.json";

// 엑셀 열 B/C/D = 목/가슴/등길이. 나머지 열은 룰의 col 과 매칭.
// T(=I), U(=J) 는 같은 공식의 중복 열이라 따로 비교.
const ALIAS: Record<string, string> = { T: "tail_crotch", U: "hindleg_armhole" };

describe("사이즈 공식 엔진 — 엑셀 시트 1과 소수 둘째 자리까지 일치", () => {
  for (const row of sheet as Record<string, number | string>[]) {
    it(`${row.size}`, () => {
      const out = computeSizes({ N: row.B as number, C: row.C as number, B: row.D as number });
      let compared = 0;
      for (const [col, v] of Object.entries(row)) {
        if (["B", "C", "D", "size"].includes(col) || typeof v !== "number") continue;
        const key = ALIAS[col] ?? DEFAULT_RULESET.rules.find((r) => r.col === col)?.key;
        expect(key, `열 ${col} 매칭 룰 없음`).toBeTruthy();
        expect(out[key!], `${row.size} ${col}(${key})`).toBeCloseTo(v, 2);
        compared++;
      }
      expect(compared).toBeGreaterThan(38);
    });
  }
});

describe("수식 평가기", () => {
  it("우선순위·괄호·단항", () => {
    expect(evaluate(parse("(C + 1) / 2 - -1"), { vars: { C: 33 }, tables: {} })).toBe(18);
  });
  it("허용되지 않는 문자 거부", () => {
    expect(() => parse("C; process.exit()")).toThrow();
  });
  it("순환 참조 거부", () => {
    expect(checkRuleSet({ tables: {}, rules: [{ key: "a", label: "", expr: "b" }, { key: "b", label: "", expr: "a" }] })).toMatch(/순환/);
  });
  it("기본 룰셋 유효", () => expect(checkRuleSet(DEFAULT_RULESET)).toBeNull());
});

describe("사이즈 매칭", () => {
  it("사이즈표 값은 자기 사이즈", () => {
    SIZE_CHART.forEach((r, i) => expect(nearestSize(r).index).toBe(i));
  });
  it("체중 구간", () => {
    expect(sizeByWeight(2.5).row.size).toBe("S");
    expect(sizeByWeight(7).row.size).toBe("2XL");
    expect(sizeByWeight(25).row.size).toBe("5XL");
  });
});
