"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/server/session";
import { db, must } from "@/lib/server/supabase";
import {
  addMeasurement,
  createOrder,
  logEvent,
  newToken,
  proceedToPattern,
  runValidation,
  saveFitting,
  setStatus,
  TOKEN_DAYS,
  type MeasureValues,
  type PetInput,
} from "@/lib/server/repo";
import type { Design } from "@/lib/pattern";
import type { OrderStatus } from "@/lib/types";

type Result = { error?: string; ok?: boolean };

function num(v: unknown, min: number, max: number, label: string): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${label} 값을 확인해 주세요 (${min}~${max}).`);
  return Math.round(n * 10) / 10;
}

function parseMeasure(v: Partial<Record<keyof MeasureValues, unknown>>): MeasureValues {
  return {
    weightKg: num(v.weightKg, 0.3, 80, "체중"),
    neck: num(v.neck, 5, 120, "목둘레"),
    chest: num(v.chest, 10, 150, "가슴둘레"),
    back: num(v.back, 5, 120, "등길이"),
  };
}

export type NewOrderInput = {
  pet: PetInput;
  design: Design;
  fabricId?: string | null;
  voc?: string;
  mode: "direct" | "link";
  measurement?: Partial<Record<keyof MeasureValues, unknown>>;
};

export async function createOrderAction(input: NewOrderInput): Promise<Result & { id?: string }> {
  const actor = await requireStaff();
  let id: string;
  try {
    if (!input.pet.name?.trim()) return { error: "반려견 이름을 입력해 주세요." };
    const measurement = input.mode === "direct" ? parseMeasure(input.measurement ?? {}) : null;
    const fabricId = input.fabricId && /^[0-9a-f-]{36}$/i.test(input.fabricId) ? input.fabricId : null;
    const o = await createOrder({ pet: { ...input.pet, name: input.pet.name.trim() }, design: input.design, fabricId, voc: input.voc, measurement, actor });
    id = o.id;
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath("/orders");
  redirect(`/orders/${id}`);
}

export async function addMeasurementAction(orderId: string, v: Partial<Record<keyof MeasureValues, unknown>>, editedFromId: string | null): Promise<Result> {
  const actor = await requireStaff();
  try {
    await addMeasurement(orderId, parseMeasure(v), editedFromId ? "owner_edit" : "consult", actor, { editedFromId });
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

/** 보정 추천값 수용 → 원래 값은 보존하고 수정값을 새 실측으로 저장 */
export async function acceptSuggestionAction(orderId: string, validationId: string): Promise<Result> {
  const actor = await requireStaff();
  try {
    const v = must(await db().from("mlv_validations").select("*, m:mlv_measurements(*)").eq("id", validationId).single(), "검증 조회") as {
      suggested: Record<string, number>;
      m: { id: string; weight_kg: number; neck_cm: number; chest_cm: number; back_cm: number };
    };
    must(await db().from("mlv_validations").update({ decision: "accept", decided_by: actor, decided_at: new Date().toISOString() }).eq("id", validationId), "판단 저장");
    await addMeasurement(
      orderId,
      {
        weightKg: Number(v.m.weight_kg),
        neck: v.suggested.neck ?? Number(v.m.neck_cm),
        chest: v.suggested.chest ?? Number(v.m.chest_cm),
        back: v.suggested.back ?? Number(v.m.back_cm),
      },
      "owner_edit",
      actor,
      { editedFromId: v.m.id },
    );
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

export async function proceedAction(orderId: string, validationId: string, grade: string): Promise<Result> {
  const actor = await requireStaff();
  try {
    await proceedToPattern(orderId, validationId, grade === "ok" ? "proceed" : "ignore", actor);
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

export async function revalidateLlmAction(orderId: string, measurementId: string): Promise<Result> {
  await requireStaff();
  try {
    await runValidation(measurementId);
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

export async function setStatusAction(orderId: string, status: OrderStatus): Promise<Result> {
  const actor = await requireStaff();
  await setStatus(orderId, status, actor);
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  return { ok: true };
}

export async function updateOrderAction(
  orderId: string,
  patch: { design?: Design; forelegType?: "narrow" | "wide" | null; petId?: string; fabricId?: string | null },
): Promise<Result> {
  const actor = await requireStaff();
  if (patch.design) must(await db().from("mlv_orders").update({ design: patch.design, updated_at: new Date().toISOString() }).eq("id", orderId), "디자인 변경");
  if (patch.fabricId !== undefined) {
    const fid = patch.fabricId && /^[0-9a-f-]{36}$/i.test(patch.fabricId) ? patch.fabricId : null;
    must(await db().from("mlv_orders").update({ fabric_id: fid, updated_at: new Date().toISOString() }).eq("id", orderId), "원단 변경");
  }
  if (patch.petId && patch.forelegType !== undefined) must(await db().from("mlv_pets").update({ foreleg_type: patch.forelegType }).eq("id", patch.petId), "체형 변경");
  await logEvent(orderId, "note", `주문 정보 변경${patch.design ? ` (디자인: ${patch.design})` : ""}${patch.fabricId !== undefined ? " (원단)" : ""}`, actor);
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

export async function renewLinkAction(orderId: string): Promise<Result> {
  const actor = await requireStaff();
  must(
    await db().from("mlv_orders").update({ measure_token: newToken(), measure_token_expires_at: new Date(Date.now() + TOKEN_DAYS * 86400e3).toISOString() }).eq("id", orderId),
    "링크 재발급",
  );
  await logEvent(orderId, "link_sent", "보호자 측정 링크 재발급", actor);
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

export async function linkCopiedAction(orderId: string): Promise<void> {
  const actor = await requireStaff();
  await logEvent(orderId, "link_sent", "측정 링크·안내 문구 복사 (카톡 발송)", actor);
}

export async function saveFittingAction(
  orderId: string,
  f: { result: "pass" | "minor_fix" | "remake" | null; fixParts: { part: string; amount_cm?: number; note?: string }[]; returned: boolean; returnReason: "size" | "other" | null; note: string },
): Promise<Result> {
  const actor = await requireStaff();
  try {
    await saveFitting(orderId, { result: f.result, fix_parts: f.fixParts, returned: f.returned, return_reason: f.returned ? f.returnReason : null, note: f.note || null }, actor);
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(`/orders/${orderId}`);
  return { ok: true };
}

/** 같은 반려견 재주문: 이름·보호자로 검색 + 최근 최종 치수 */
export async function searchPetsAction(q: string) {
  await requireStaff();
  const s = q.trim();
  if (s.length < 1) return [];
  const pets = must(
    await db()
      .from("mlv_pets")
      .select("*, breed:mlv_breeds(name_ko), orders:mlv_orders(id, created_at, measurements:mlv_measurements(weight_kg, neck_cm, chest_cm, back_cm, is_final, created_at))")
      .or(`name.ilike.%${s.replace(/[%,()]/g, "")}%,owner_name.ilike.%${s.replace(/[%,()]/g, "")}%,owner_contact.ilike.%${s.replace(/[%,()]/g, "")}%`)
      .order("created_at", { ascending: false })
      .limit(10),
    "반려견 검색",
  ) as (import("@/lib/types").Pet & {
    breed: { name_ko: string } | null;
    orders: { id: string; created_at: string; measurements: { weight_kg: number; neck_cm: number; chest_cm: number; back_cm: number; is_final: boolean; created_at: string }[] }[];
  })[];
  return pets.map(({ orders, ...p }) => {
    const ms = orders.flatMap((o) => o.measurements).sort((a, b) => Number(b.is_final) - Number(a.is_final) || b.created_at.localeCompare(a.created_at));
    return { ...p, last: ms[0] ?? null };
  });
}

