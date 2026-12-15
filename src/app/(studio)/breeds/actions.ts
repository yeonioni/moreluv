"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, must } from "@/lib/server/supabase";
import { requireStaff } from "@/lib/server/session";
import { SEED_BREEDS, seedSamples } from "@/lib/validation/seed";
import type { Coat } from "@/lib/validation";
import type { Breed } from "@/lib/types";
import { parseCoat, parseSex, parseWorkbook, type UploadPreview, type UploadRow } from "./excel";

export type ActionState = { ok?: string; error?: string };

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const numOf = (f: FormData, k: string) => {
  const v = Number(str(f, k).replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : null;
};
const coatOf = (v: string): Coat | null => (v === "short" || v === "long" || v === "double" ? v : parseCoat(v));
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

function refresh(breedId?: string) {
  revalidatePath("/breeds");
  if (breedId) revalidatePath(`/breeds/${breedId}`);
}

// ───────── 견종 마스터 ─────────

export async function addBreed(_: ActionState, f: FormData): Promise<ActionState> {
  await requireStaff();
  const name = str(f, "name_ko").replace(/\s+/g, " ");
  if (!name) return { error: "견종 한글명을 입력해 주세요." };
  const r = await db()
    .from("mlv_breeds")
    .insert({ name_ko: name, name_en: str(f, "name_en") || null, body_type: str(f, "body_type") || null, default_coat: coatOf(str(f, "default_coat")) })
    .select("id")
    .single();
  if (r.error?.code === "23505") return { error: `'${name}'은(는) 이미 등록된 견종입니다.` };
  if (r.error) return { error: `견종 추가 실패: ${r.error.message}` };
  refresh();
  return { ok: `'${name}' 견종을 추가했습니다.` };
}

export async function updateBreed(id: string, _: ActionState, f: FormData): Promise<ActionState> {
  await requireStaff();
  const name = str(f, "name_ko").replace(/\s+/g, " ");
  if (!name) return { error: "견종 한글명을 입력해 주세요." };
  const r = await db()
    .from("mlv_breeds")
    .update({ name_ko: name, name_en: str(f, "name_en") || null, body_type: str(f, "body_type") || null, default_coat: coatOf(str(f, "default_coat")) })
    .eq("id", id);
  if (r.error?.code === "23505") return { error: `'${name}'은(는) 이미 등록된 견종입니다.` };
  if (r.error) return { error: `저장 실패: ${r.error.message}` };
  refresh(id);
  return { ok: "저장했습니다." };
}

export async function deleteBreed(id: string): Promise<ActionState> {
  await requireStaff();
  const pets = must(await db().from("mlv_pets").select("id").eq("breed_id", id).limit(1), "반려견 조회") as { id: string }[];
  if (pets.length) return { error: "이 견종으로 등록된 반려견이 있어 삭제할 수 없습니다." };
  const r = await db().from("mlv_breeds").delete().eq("id", id);
  if (r.error) return { error: `삭제 실패: ${r.error.message}` };
  refresh();
  redirect("/breeds");
}

// ───────── 실측 데이터 ─────────

export async function addMeasurement(breedId: string, _: ActionState, f: FormData): Promise<ActionState> {
  await requireStaff();
  const w = numOf(f, "weight_kg");
  const n = numOf(f, "neck_cm");
  const c = numOf(f, "chest_cm");
  const b = numOf(f, "back_cm");
  if (!w || !n || !c || !b) return { error: "체중·목둘레·가슴둘레·등길이를 모두 입력해 주세요." };
  const src = str(f, "source");
  const source = src === "fitting" || src === "external" ? src : "consult";
  const sexRaw = str(f, "sex");
  const r = await db()
    .from("mlv_breed_measurements")
    .insert({ breed_id: breedId, weight_kg: w, neck_cm: n, chest_cm: c, back_cm: b, sex: sexRaw ? parseSex(sexRaw) : null, coat: coatOf(str(f, "coat")), source });
  if (r.error) return { error: `저장 실패: ${r.error.message}` };
  refresh(breedId);
  return { ok: `추가했습니다 (${w}kg · ${n}/${c}/${b}cm).` };
}

export async function deleteMeasurement(id: string, breedId: string): Promise<void> {
  await requireStaff();
  must(await db().from("mlv_breed_measurements").delete().eq("id", id), "실측 데이터 삭제");
  refresh(breedId);
}

// ───────── 엑셀 일괄 업로드 ─────────

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

async function breedIndex(): Promise<Map<string, string>> {
  const breeds = must(await db().from("mlv_breeds").select("id, name_ko, name_en"), "견종 조회") as Pick<Breed, "id" | "name_ko" | "name_en">[];
  const m = new Map<string, string>();
  breeds.forEach((b) => {
    if (b.name_en) m.set(norm(b.name_en), b.id);
  });
  breeds.forEach((b) => m.set(norm(b.name_ko), b.id)); // 한글명 우선
  return m;
}

export type PreviewState = UploadPreview | { error: string } | null;

export async function previewUpload(_: PreviewState, f: FormData): Promise<PreviewState> {
  await requireStaff();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return { error: "엑셀 파일(.xlsx)을 선택해 주세요." };
  if (!/\.xlsx$/i.test(file.name)) return { error: ".xlsx 파일만 올릴 수 있습니다. (.xls·.csv 는 엑셀에서 '다른 이름으로 저장 → xlsx' 해 주세요)" };
  if (file.size > 10 * 1024 * 1024) return { error: "파일이 너무 큽니다 (10MB 이하)." };
  try {
    const p = await parseWorkbook(await file.arrayBuffer());
    const idx = await breedIndex();
    const newBreeds = [...new Set(p.rows.filter((r) => !idx.has(norm(r.breed))).map((r) => r.breed))];
    return { ...p, newBreeds };
  } catch (e) {
    return { error: `파일을 읽지 못했습니다: ${errMsg(e)}` };
  }
}

export async function commitUpload(rows: UploadRow[]): Promise<ActionState> {
  await requireStaff();
  const valid = rows.filter(
    (r) =>
      r.breed?.trim() &&
      [r.weightKg, r.neck, r.chest, r.back].every((v) => typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1000),
  );
  if (!valid.length) return { error: "저장할 행이 없습니다." };
  try {
    let idx = await breedIndex();
    const missing = [...new Set(valid.filter((r) => !idx.has(norm(r.breed))).map((r) => r.breed.trim().replace(/\s+/g, " ")))];
    if (missing.length) {
      must(
        await db().from("mlv_breeds").upsert(missing.map((name_ko) => ({ name_ko })), { onConflict: "name_ko", ignoreDuplicates: true }),
        "견종 자동 생성",
      );
      idx = await breedIndex();
    }
    const inserts = valid.map((r) => ({
      breed_id: idx.get(norm(r.breed))!,
      weight_kg: r.weightKg,
      sex: r.sex === "m" || r.sex === "f" ? r.sex : null,
      coat: r.coat === "short" || r.coat === "long" || r.coat === "double" ? r.coat : null,
      neck_cm: r.neck,
      chest_cm: r.chest,
      back_cm: r.back,
      source: r.source === "fitting" || r.source === "external" ? r.source : "consult",
    }));
    for (let i = 0; i < inserts.length; i += 500) {
      must(await db().from("mlv_breed_measurements").insert(inserts.slice(i, i + 500)), "실측 데이터 저장");
    }
    refresh();
    return { ok: `${inserts.length}건 저장했습니다${missing.length ? ` (새 견종 ${missing.length}종 자동 추가)` : ""}.` };
  } catch (e) {
    return { error: errMsg(e) };
  }
}

// ───────── 개발용 시드 ─────────

export async function insertSeed(): Promise<ActionState> {
  await requireStaff();
  try {
    let added = 0;
    for (const sb of SEED_BREEDS) {
      let breed = must(await db().from("mlv_breeds").select("id").eq("name_ko", sb.name_ko).maybeSingle(), "견종 조회") as { id: string } | null;
      if (!breed) {
        breed = must(
          await db()
            .from("mlv_breeds")
            .insert({ name_ko: sb.name_ko, name_en: sb.name_en, body_type: sb.body_type, default_coat: sb.default_coat })
            .select("id")
            .single(),
          "견종 추가",
        ) as { id: string };
      }
      const has = must(await db().from("mlv_breed_measurements").select("id").eq("breed_id", breed.id).eq("source", "seed").limit(1), "시드 조회") as { id: string }[];
      if (has.length) continue;
      const rows = seedSamples(sb.base).map((s) => ({
        breed_id: breed!.id,
        weight_kg: s.weightKg,
        coat: sb.default_coat,
        neck_cm: s.neck,
        chest_cm: s.chest,
        back_cm: s.back,
        source: "seed",
      }));
      must(await db().from("mlv_breed_measurements").insert(rows), "시드 저장");
      added += rows.length;
    }
    refresh();
    return added ? { ok: `시드 데이터 ${added}건을 넣었습니다.` } : { ok: "시드 데이터가 이미 들어 있습니다." };
  } catch (e) {
    return { error: errMsg(e) };
  }
}

export async function deleteSeed(): Promise<ActionState> {
  await requireStaff();
  try {
    const del = must(await db().from("mlv_breed_measurements").delete().eq("source", "seed").select("id"), "시드 삭제") as { id: string }[];
    // 시드로 만든 견종 중 남은 데이터·반려견이 없는 것만 정리
    let removed = 0;
    for (const sb of SEED_BREEDS) {
      const b = must(await db().from("mlv_breeds").select("id").eq("name_ko", sb.name_ko).maybeSingle(), "견종 조회") as { id: string } | null;
      if (!b) continue;
      const [m, p] = await Promise.all([
        db().from("mlv_breed_measurements").select("id").eq("breed_id", b.id).limit(1),
        db().from("mlv_pets").select("id").eq("breed_id", b.id).limit(1),
      ]);
      if ((must(m, "조회") as unknown[]).length || (must(p, "조회") as unknown[]).length) continue;
      must(await db().from("mlv_breeds").delete().eq("id", b.id), "견종 삭제");
      removed++;
    }
    refresh();
    return { ok: `시드 데이터 ${del.length}건 삭제${removed ? `, 빈 시드 견종 ${removed}종 정리` : ""}.` };
  } catch (e) {
    return { error: errMsg(e) };
  }
}
