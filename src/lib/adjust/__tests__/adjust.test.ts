import { describe, expect, it } from "vitest";
import { computeSizes } from "@/lib/sizing";
import {
  applyAdjust,
  checkAdjustSet,
  chipText,
  coatAllowance,
  DEFAULT_ADJUST_RULES,
  matches,
  type AdjustRuleSet,
} from "..";

const S = { N: 22, C: 33, B: 24 };

describe("보정 규칙 매칭", () => {
  it("조건이 없으면 매칭 안 함", () => expect(matches({}, { sex: "m" })).toBe(false));
  it("성별", () => {
    expect(matches({ sex: ["m"] }, { sex: "m" })).toBe(true);
    expect(matches({ sex: ["m"] }, { sex: "f" })).toBe(false);
    expect(matches({ sex: ["m"] }, {})).toBe(false);
  });
  it("체형은 부분 일치", () => expect(matches({ bodyTypes: ["장허리"] }, { bodyType: "장허리" })).toBe(true));
  it("모질 + 원단을 모두 만족해야", () => {
    const c = { coats: ["long" as const], stretch: ["none" as const] };
    expect(matches(c, { coat: "long", fabric: { stretchType: "none" } })).toBe(true);
    expect(matches(c, { coat: "long", fabric: { stretchType: "stretch" } })).toBe(false);
  });
  it("고신축 = 신축 + 가로 신축률 기준 이상", () => {
    const c = { stretch: ["stretch" as const], minStretchPct: 30 };
    expect(matches(c, { fabric: { stretchType: "stretch", stretchX: 35 } })).toBe(true);
    expect(matches(c, { fabric: { stretchType: "stretch", stretchX: 15 } })).toBe(false);
  });
});

describe("보정 적용", () => {
  it("규칙이 없으면 엑셀 계산값 그대로", () => {
    const r = applyAdjust(S, { sex: "m" }, { rules: [] });
    expect(r.after).toEqual(computeSizes(S));
    expect(r.applied).toHaveLength(0);
    expect(r.changedKeys).toHaveLength(0);
  });

  it("수컷: 배판 밑단 끝점(AS)만 −2cm", () => {
    const r = applyAdjust(S, { sex: "m" }, DEFAULT_ADJUST_RULES);
    expect(r.after.belly_hem_end).toBeCloseTo(r.before.belly_hem_end - 2, 6);
    expect(r.changedKeys).toEqual(["belly_hem_end"]);
    expect(r.applied.map((a) => a.chip)).toEqual(["수컷 · 배판 밑단 −2cm"]);
    expect(r.applied[0].needsReview).toBe(true);
  });

  it("장모: 실측 입력에 더해 파생 치수 전체에 반영", () => {
    const r = applyAdjust(S, { coat: "long" }, DEFAULT_ADJUST_RULES);
    expect(r.bodyAfter).toEqual({ N: 23, C: 34, B: 24 });
    expect(r.after.body_base).toBeCloseTo((34 + 1) / 2, 6); // AN = (C+1)/2
    expect(r.after.back_neck_w).toBeCloseTo(23 / 4 + 1, 6); // AH = N/4+1
    expect(r.after.tshirt_back).toBeCloseTo(r.before.tshirt_back, 6); // 등길이 무관
  });

  it("수컷 비숑(장모) + 비신축: 규칙이 순서대로 누적", () => {
    const r = applyAdjust(S, { sex: "m", coat: "long", fabric: { stretchType: "none" } }, DEFAULT_ADJUST_RULES);
    expect(r.bodyAfter.C).toBeCloseTo(33 + 1 + 1.5, 6);
    expect(r.applied.map((a) => a.tag)).toEqual(["수컷", "장모", "비신축"]);
    // 배판 밑단은 B 기반이라 둘레 보정과 무관하게 −2
    expect(r.after.belly_hem_end).toBeCloseTo(24 * 0.4 - 2, 6);
  });

  it("곱하기 (장허리 등길이 ×1.03)", () => {
    const r = applyAdjust({ N: 28, C: 42, B: 45 }, { bodyType: "장허리" }, DEFAULT_ADJUST_RULES);
    expect(r.bodyAfter.B).toBeCloseTo(45 * 1.03, 4);
    expect(r.after.tshirt_back).toBeCloseTo(45 * 1.03 * 0.8, 3);
  });

  it("꺼진 규칙은 적용 안 함", () => {
    const set: AdjustRuleSet = { rules: DEFAULT_ADJUST_RULES.rules.map((r) => ({ ...r, enabled: r.id !== "male-belly" })) };
    expect(applyAdjust(S, { sex: "m" }, set).applied).toHaveLength(0);
  });

  it("제도 파라미터 효과는 수식을 감싼다", () => {
    const set: AdjustRuleSet = {
      rules: [{ id: "p", name: "p", tag: "수컷", when: { sex: ["m"] }, effects: [{ target: "param:hem_end", op: "add", value: 0.5 }], reason: "", enabled: true, needsReview: false }],
    };
    const r = applyAdjust(S, { sex: "m" }, set);
    expect(r.params.hem_end).toBe("(2) + (0.5)");
    expect(r.paramsBefore.hem_end).toBe("2");
  });
});

describe("규칙 검증·부가", () => {
  it("기본 규칙 유효", () => expect(checkAdjustSet(DEFAULT_ADJUST_RULES)).toBeNull());
  it("조건 없는 규칙 거부", () => {
    expect(
      checkAdjustSet({ rules: [{ id: "x", name: "x", tag: "x", when: {}, effects: [{ target: "C", op: "add", value: 1 }], reason: "", enabled: true, needsReview: true }] }),
    ).toMatch(/조건/);
  });
  it("알 수 없는 대상·과한 값 거부", () => {
    const base = { id: "x", name: "x", tag: "x", when: { sex: ["m" as const] }, reason: "", enabled: true, needsReview: true };
    expect(checkAdjustSet({ rules: [{ ...base, effects: [{ target: "zzz", op: "add", value: 1 }] }] })).toMatch(/알 수 없는/);
    expect(checkAdjustSet({ rules: [{ ...base, effects: [{ target: "C", op: "add", value: 30 }] }] })).toMatch(/±10/);
  });
  it("칩 문구", () => expect(chipText({ tag: "장모", effects: [{ target: "C", op: "add", value: 1 }] })).toBe("장모 · 가슴 +1cm"));
  it("모질 털 여유", () => {
    expect(coatAllowance(DEFAULT_ADJUST_RULES, "double")).toMatchObject({ neck: 1, chest: 1 });
    expect(coatAllowance(DEFAULT_ADJUST_RULES, "short")).toMatchObject({ neck: 0, chest: 0 });
  });
});
