import { describe, expect, it } from "vitest";
import { validate, quickRange, breedStats } from "..";
import { SEED_BREEDS, seedSamples } from "../seed";

const poodle = seedSamples(SEED_BREEDS[0].base, 14, 1);
const bulldog = seedSamples(SEED_BREEDS[1].base, 14, 2);

describe("견종 기준 검증", () => {
  it("푸들 7kg 정상 치수 → 정상", () => {
    const r = validate({ weightKg: 7, neck: 30, chest: 42, back: 37 }, poodle);
    expect(r.basis).toBe("breed");
    expect(r.parts.every((p) => p.grade === "ok")).toBe(true);
    expect(r.ratios.every((p) => p.grade === "ok")).toBe(true);
  });

  it("목둘레를 귀 밑에서 잼(24cm) → 재측정 + 목둘레 추천값 ≈ 30", () => {
    const r = validate({ weightKg: 7, neck: 24, chest: 42, back: 37 }, poodle);
    expect(r.grade).toBe("remeasure");
    expect(r.parts.find((p) => p.part === "neck")!.grade).toBe("remeasure");
    expect(r.suggested.neck).toBeGreaterThan(28);
    expect(r.suggested.neck).toBeLessThan(32);
    expect(r.suggested.chest).toBeUndefined();
  });

  it("가슴을 허리에서 재 약간 작음(38cm) → 주의 이상", () => {
    const r = validate({ weightKg: 7, neck: 30, chest: 38, back: 37 }, poodle);
    expect(["warn", "remeasure"]).toContain(r.grade);
  });

  it("불독은 같은 7kg 이라도 가슴 58 이 정상 (견종별 기준)", () => {
    const r = validate({ weightKg: 7, neck: 37, chest: 58, back: 30 }, bulldog);
    expect(r.parts.every((p) => p.grade === "ok")).toBe(true);
    // 푸들 기준이었다면 재측정
    expect(validate({ weightKg: 7, neck: 37, chest: 58, back: 30 }, poodle).grade).toBe("remeasure");
  });

  it("체중 정규화: 다른 체중 표본으로도 통계 계산", () => {
    const s = breedStats(poodle, 5);
    expect(s.chest!.mean).toBeGreaterThan(35);
    expect(s.chest!.mean).toBeLessThan(40);
  });
});

describe("데이터 부족 대체 검증", () => {
  it("표본 없음 → fallback, 비율 정상이면 z 판정 없음", () => {
    const r = validate({ weightKg: 7, neck: 30, chest: 46, back: 35 }, []);
    expect(r.basis).toBe("fallback");
    expect(r.parts.every((p) => p.z === null)).toBe(true);
    expect(r.grade).toBe("ok");
  });
  it("등길이를 꼬리 끝까지 잼 → 비율 이탈로 재측정", () => {
    const r = validate({ weightKg: 7, neck: 28, chest: 42, back: 60 }, []);
    expect(r.ratios.find((x) => x.key === "backChest")!.grade).toBe("remeasure");
    expect(r.grade).toBe("remeasure");
    expect(r.suggested.back).toBeDefined();
  });
  it("체중과 실측 사이즈가 2단계 이상 차이 → 주의", () => {
    const r = validate({ weightKg: 2.5, neck: 30, chest: 50, back: 37 }, []);
    expect(r.sizeCheck.grade).toBe("warn");
  });
});

describe("마법사 즉시 범위 체크", () => {
  it("7kg 가슴 범위에 42·58 포함, 20 제외", () => {
    const [lo, hi] = quickRange("chest", 7);
    expect(lo).toBeLessThan(42);
    expect(hi).toBeGreaterThan(58);
    expect(lo).toBeGreaterThan(20);
  });
});
