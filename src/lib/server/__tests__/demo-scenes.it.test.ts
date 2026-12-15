// 발표 장면용 데모 시드 — MLV_DEMO=1 일 때만 실행. 로컬 Supabase 전용.
//   MLV_DEMO=1 npx vitest run demo-scenes
// 원격(supabase.co) 주소면 실행을 거부한다. 운영 DB 에 넣지 말 것.
// 만든 주문 id·보호자 링크 토큰은 .demo-orders.json 에 남긴다 (스크린샷 스크립트가 읽음).
import { writeFileSync } from "fs";
import path from "path";
import { expect, it } from "vitest";
import { addMeasurement, createOrder, proceedToPattern } from "../repo";
import { db, must } from "../supabase";
import { SEED_BREEDS, seedSamples } from "../../validation/seed";

const OWNER = "데모 보호자";

const BREEDS = [
  ...SEED_BREEDS,
  // 비숑: 수컷·암컷 표본을 반씩 넣어 '같은 성별 기준' 비교가 보이게 한다
  { name_ko: "비숑", name_en: "Bichon Frise", body_type: "표준", default_coat: "long", base: { neck: 28, chest: 44, back: 33 } },
] as const;

function isLocal(url: string | undefined) {
  return !!url && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url);
}

async function ensureBreed(b: (typeof BREEDS)[number], seed: number, sexed: boolean): Promise<string> {
  const ex = (await db().from("mlv_breeds").select("id").eq("name_ko", b.name_ko).maybeSingle()).data as { id: string } | null;
  const id =
    ex?.id ??
    (must(
      await db().from("mlv_breeds").insert({ name_ko: b.name_ko, name_en: b.name_en, body_type: b.body_type, default_coat: b.default_coat }).select("id").single(),
      "견종 추가",
    ) as { id: string }).id;
  const has = (await db().from("mlv_breed_measurements").select("id").eq("breed_id", id).limit(1)).data ?? [];
  if (!has.length) {
    const rows = seedSamples(b.base, 14, seed).map((s, i) => ({
      breed_id: id,
      weight_kg: s.weightKg,
      coat: b.default_coat,
      sex: sexed ? (i % 2 ? "f" : "m") : null,
      neck_cm: s.neck,
      chest_cm: s.chest,
      back_cm: s.back,
      source: "seed",
    }));
    must(await db().from("mlv_breed_measurements").insert(rows), "시드 저장");
  }
  return id;
}

async function fabricId(name: string): Promise<string | null> {
  const r = (await db().from("mlv_fabrics").select("id").eq("name", name).maybeSingle()).data as { id: string } | null;
  return r?.id ?? null;
}

/** 같은 이름의 데모 반려견 주문이 이미 있으면 그 주문을 돌려준다 (재실행해도 중복 생성 안 함) */
async function existing(petName: string) {
  const r = (await db()
    .from("mlv_orders")
    .select("id, measure_token, pet:mlv_pets!inner(name, owner_name)")
    .eq("pet.name", petName)
    .eq("pet.owner_name", OWNER)
    .limit(1)
    .maybeSingle()).data as { id: string; measure_token: string | null } | null;
  return r;
}

type Ref = { id: string; token: string };

/** 같은 이름의 데모 주문이 있으면 그대로, 없으면 make() 로 만든다 */
async function scene(petName: string, make: () => Promise<{ id: string; measure_token: string | null }>): Promise<Ref> {
  const r = (await existing(petName)) ?? (await make());
  return { id: r.id, token: r.measure_token ?? "" };
}

async function latestValidation(orderId: string) {
  const ms = must(
    await db().from("mlv_measurements").select("id, validations:mlv_validations(id, grade, created_at)").eq("order_id", orderId).order("created_at", { ascending: false }).limit(1),
    "검증 조회",
  ) as { id: string; validations: { id: string; grade: string; created_at: string }[] }[];
  const v = ms[0]?.validations.sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  return v ?? null;
}

it.skipIf(!process.env.MLV_DEMO)(
  "발표 장면 데모 데이터",
  async () => {
    if (!isLocal(process.env.NEXT_PUBLIC_SUPABASE_URL) && !process.env.MLV_DEMO_ALLOW_REMOTE) {
      throw new Error("로컬 Supabase(127.0.0.1/localhost)에서만 실행합니다. 운영 DB 에는 넣지 마세요.");
    }
    const ids: Record<string, string> = {};
    for (const [i, b] of BREEDS.entries()) ids[b.name_ko] = await ensureBreed(b, i + 11, b.name_ko === "비숑");
    const oxford = await fabricId("옥스포드 면 (하트 프린트)");
    const jersey = await fabricId("면 싱글 저지 (아이보리)");
    const out: Record<string, Ref> = {};

    // 장면 A (2-1·2-2·2-3): 수컷 비숑 장모 + 비신축 원단 → 보정 칩 여러 개, 패턴 단계까지
    out.bichon = await scene("몽실", async () => {
      const o = await createOrder({
        pet: { name: "몽실", breedId: ids["비숑"], sex: "m", coat: "long", ownerName: OWNER, ownerContact: "010-0000-0001" },
        design: "tshirt",
        fabricId: oxford,
        measurement: { weightKg: 6.2, neck: 27.5, chest: 44, back: 33 },
        actor: "데모",
      });
      const v = await latestValidation(o.id);
      if (v) await proceedToPattern(o.id, v.id, v.grade === "ok" ? "proceed" : "accept", "데모");
      return o;
    });

    // 장면 B (1-2): 목을 머리 쪽에서 잘못 잰 푸들 → 재측정 필요
    out.poodle = await scene("보리", async () => {
      const o = await createOrder({
        pet: { name: "보리", breedId: ids["푸들"], sex: "f", coat: "long", ownerName: OWNER },
        design: "tshirt",
        fabricId: jersey,
        measurement: { weightKg: 6.5, neck: 21, chest: 41, back: 36 },
        actor: "데모",
      });
      return o;
    });
    const bv = await latestValidation(out.poodle.id);
    expect(bv?.grade).toBe("remeasure");

    // 장면 C: 정상 닥스훈트 (장허리 보정만), 패턴 단계까지
    out.dachshund = await scene("소시지", async () => {
      const o = await createOrder({
        pet: { name: "소시지", breedId: ids["닥스훈트"], sex: "m", coat: "short", ownerName: OWNER },
        design: "semicrop",
        fabricId: jersey,
        measurement: { weightKg: 7, neck: 28, chest: 42, back: 45 },
        actor: "데모",
      });
      const v = await latestValidation(o.id);
      if (v) await proceedToPattern(o.id, v.id, v.grade === "ok" ? "proceed" : "accept", "데모");
      return o;
    });

    // 대시보드 '측정 오류 사전 차단': 재측정 요청 후 값이 바뀐 주문 1건
    out.blocked = await scene("두부", async () => {
      const o = await createOrder({
        pet: { name: "두부", breedId: ids["푸들"], sex: "m", coat: "long", ownerName: OWNER },
        design: "tshirt",
        measurement: { weightKg: 5.5, neck: 20, chest: 39, back: 34 },
        actor: "데모",
      });
      await addMeasurement(o.id, { weightKg: 5.5, neck: 27.5, chest: 39, back: 34 }, "remeasure", "데모");
      return o;
    });

    // 1-1 보호자 마법사 캡처용: 측정 링크 대기 중인 포메라니안
    out.link = await scene("솜이", async () => {
      const o = await createOrder({
        pet: { name: "솜이", breedId: ids["포메라니안"], sex: "f", coat: "double", ownerName: OWNER },
        design: "crop",
        measurement: null,
        actor: "데모",
      });
      return o;
    });

    writeFileSync(path.resolve(__dirname, "../../../../.demo-orders.json"), JSON.stringify(out, null, 2));
  },
  120_000,
);
