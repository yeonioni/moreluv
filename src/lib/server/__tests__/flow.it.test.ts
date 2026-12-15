// 통합 테스트 — 실제(로컬) Supabase 필요. MLV_IT=1 일 때만 실행:
//   MLV_IT=1 NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx vitest run flow.it
import { describe, expect, it } from "vitest";
import { addMeasurement, createOrder, getOrderFull, proceedToPattern, saveFitting } from "../repo";
import { ordersPdf } from "../pattern-job";
import { db } from "../supabase";
import { SEED_BREEDS, seedSamples } from "../../validation/seed";

describe.skipIf(!process.env.MLV_IT)("주문 전체 흐름 (DB)", () => {
  it("상담 입력 → 검증(재측정) → 수정 → 진행 → PDF → 피팅 → 견종 DB 누적", async () => {
    // 견종 + 시드
    const name = `IT푸들-${Date.now()}`;
    const breed = (await db().from("mlv_breeds").insert({ name_ko: name, default_coat: "long" }).select("*").single()).data!;
    await db().from("mlv_breed_measurements").insert(
      seedSamples(SEED_BREEDS[0].base, 14, 3).map((s) => ({ breed_id: breed.id, weight_kg: s.weightKg, neck_cm: s.neck, chest_cm: s.chest, back_cm: s.back, source: "seed" })),
    );

    const order = await createOrder({
      pet: { name: "콩이", breedId: breed.id, coat: "long", ownerName: "테스트" },
      design: "tshirt",
      measurement: { weightKg: 7, neck: 24, chest: 42, back: 37 }, // 목을 귀 밑에서 잰 상황
      actor: "IT",
    });
    expect(order.status).toBe("validate");
    let o = (await getOrderFull(order.id))!;
    const v1 = o.measurements[0].validations[0];
    expect(v1.grade).toBe("remeasure");
    expect(v1.suggested.neck).toBeGreaterThan(28);
    expect(v1.customer_message).toContain("목둘레");

    const { validation: v2 } = await addMeasurement(order.id, { weightKg: 7, neck: 30, chest: 42, back: 37 }, "owner_edit", "IT", { editedFromId: o.measurements[0].id });
    expect(v2.grade).toBe("ok");
    await proceedToPattern(order.id, v2.id, "proceed", "IT");

    const { bytes } = await ordersPdf([order.id], "a4", "IT");
    expect(bytes.byteLength).toBeGreaterThan(10_000);
    o = (await getOrderFull(order.id))!;
    expect(o.status).toBe("printed");
    expect(o.patterns).toHaveLength(1);

    await saveFitting(order.id, { result: "pass", fix_parts: [], returned: false, return_reason: null, note: null }, "IT");
    o = (await getOrderFull(order.id))!;
    expect(o.status).toBe("fitted");
    const added = (await db().from("mlv_breed_measurements").select("*").eq("order_id", order.id)).data!;
    expect(added).toHaveLength(1);
    expect(Number(added[0].neck_cm)).toBe(30);
  }, 60_000);
});
