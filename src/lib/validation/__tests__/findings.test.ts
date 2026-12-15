// 1-2 검증 보강: 성별 기준, 털 여유 규칙 근거, "AI가 걸러낸 측정 오류", 사전 차단 건수
import { describe, expect, it } from "vitest";
import { countBlockedErrors, validate, type Sample } from "..";
import { SEED_BREEDS, seedSamples } from "../seed";

const poodle = seedSamples(SEED_BREEDS[0].base, 14, 1);

describe("성별 기준 비교", () => {
  // 수컷이 암컷보다 10% 큰 견종
  const males: Sample[] = seedSamples({ neck: 33, chest: 46, back: 40 }, 8, 3).map((s) => ({ ...s, sex: "m" }));
  const females: Sample[] = seedSamples({ neck: 28, chest: 39, back: 35 }, 8, 4).map((s) => ({ ...s, sex: "f" }));
  it("같은 성별 표본이 5건 이상이면 같은 성별끼리 비교", () => {
    const r = validate({ weightKg: 7, neck: 28, chest: 39, back: 35, sex: "f" }, [...males, ...females]);
    expect(r.sexBasis).toBe("same");
    expect(r.sexSampleCount).toBeGreaterThanOrEqual(5);
    expect(r.parts.every((p) => p.grade === "ok")).toBe(true);
  });
  it("같은 성별이 부족하면 전체 기준 + 표시", () => {
    const r = validate({ weightKg: 7, neck: 28, chest: 39, back: 35, sex: "f" }, [...males, ...females.slice(0, 3)]);
    expect(r.sexBasis).toBe("all");
    expect(r.sexSampleCount).toBeLessThan(5);
  });
  it("성별 미상이면 null", () => expect(validate({ weightKg: 7, neck: 30, chest: 42, back: 37 }, poodle).sexBasis).toBeNull());
});

describe("AI가 걸러낸 측정 오류 (findings)", () => {
  it("목을 귀 밑에서 잼 → neck_head + 보정 추천값", () => {
    const r = validate({ weightKg: 7, neck: 24, chest: 42, back: 37 }, poodle);
    const f = r.findings!.find((x) => x.part === "neck")!;
    expect(f.kind).toBe("neck_head");
    expect(f.title).toContain("머리 쪽");
    expect(f.evidence).toMatch(/가슴\/목 비율/);
    expect(f.suggested).toBeGreaterThan(28);
  });
  it("등길이를 꼬리 끝까지 → back_tail", () => {
    const r = validate({ weightKg: 7, neck: 28, chest: 42, back: 60 }, []);
    expect(r.findings!.map((x) => x.kind)).toContain("back_tail");
  });
  it("장모 가슴이 큼 → 털 여유 규칙과 비교한 근거", () => {
    const r = validate({ weightKg: 7, neck: 30, chest: 47, back: 37, coat: "long", furAllowance: { neck: 1, chest: 1 } }, poodle);
    const f = r.findings!.find((x) => x.part === "chest")!;
    expect(f.kind).toBe("fur");
    expect(f.evidence).toContain("털 여유 규칙 +1cm");
    expect(r.parts.find((p) => p.part === "chest")!.reason).toContain("털 여유 규칙(+1cm)");
  });
  it("정상이면 비어 있음", () => {
    expect(validate({ weightKg: 7, neck: 30, chest: 42, back: 37 }, poodle).findings).toEqual([]);
  });
});

describe("측정 오류 사전 차단 건수", () => {
  const m = (order_id: string, t: string, neck: number, grade: "ok" | "warn" | "remeasure") => ({
    order_id,
    created_at: t,
    neck_cm: neck,
    chest_cm: 42,
    back_cm: 37,
    validations: [{ grade, created_at: t }],
  });
  it("재측정 요청 후 값이 바뀐 주문만 센다", () => {
    const r = countBlockedErrors([
      m("a", "1", 24, "remeasure"),
      m("a", "2", 30, "ok"), // 바뀜 → 차단
      m("b", "1", 24, "remeasure"), // 아직 재측정 안 함
      m("c", "1", 24, "remeasure"),
      m("c", "2", 24, "remeasure"), // 같은 값 다시 입력
      m("d", "1", 30, "ok"),
    ]);
    expect(r).toEqual({ blocked: 1, flagged: 3, orderIds: ["a"] });
  });
});
