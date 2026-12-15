// 로컬 데모 데이터 생성 — MLV_DEMO=1 일 때만. 운영 DB 에 실행하지 말 것.
import { it } from "vitest";
import { createOrder } from "../repo";
import { db } from "../supabase";
import { SEED_BREEDS, seedSamples } from "../../validation/seed";

it.skipIf(!process.env.MLV_DEMO)("데모 데이터", async () => {
  const ids: Record<string, string> = {};
  for (const [i, b] of SEED_BREEDS.entries()) {
    const ex = (await db().from("mlv_breeds").select("id").eq("name_ko", b.name_ko).maybeSingle()).data;
    const id = ex?.id ?? (await db().from("mlv_breeds").insert({ name_ko: b.name_ko, name_en: b.name_en, body_type: b.body_type, default_coat: b.default_coat }).select("id").single()).data!.id;
    ids[b.name_ko] = id;
    if (!ex)
      await db().from("mlv_breed_measurements").insert(
        seedSamples(b.base, 14, i + 11).map((s) => ({ breed_id: id, weight_kg: s.weightKg, neck_cm: s.neck, chest_cm: s.chest, back_cm: s.back, source: "seed" })),
      );
  }
  await createOrder({ pet: { name: "보리", breedId: ids["푸들"], coat: "long", ownerName: "김보호" }, design: "tshirt", measurement: { weightKg: 6.5, neck: 23, chest: 41, back: 36 }, actor: "데모" });
  await createOrder({ pet: { name: "두부", breedId: ids["불독"], coat: "short", ownerName: "이보호" }, design: "tshirt", measurement: { weightKg: 7, neck: 37, chest: 58, back: 30 }, actor: "데모" });
  await createOrder({ pet: { name: "소시지", breedId: ids["닥스훈트"], coat: "short", ownerName: "박보호" }, design: "tshirt", measurement: { weightKg: 7, neck: 28, chest: 42, back: 58 }, actor: "데모" });
  await createOrder({ pet: { name: "솜이", breedId: ids["포메라니안"], coat: "double", ownerName: "최보호", ownerContact: "010-0000-0000" }, design: "tshirt", measurement: null, actor: "데모" });
  await createOrder({ pet: { name: "까미", breedText: "믹스", coat: "short", ownerName: "정보호" }, design: "semicrop", measurement: { weightKg: 5, neck: 27, chest: 44, back: 32 }, actor: "데모" });
}, 60_000);
