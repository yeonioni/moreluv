"use server";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/server/supabase";
import { requireStaff } from "@/lib/server/session";

// 원단 마스터 (PRD F9) — 보정 규칙(신축 유형)과 가상 피팅(색·무늬 설명)이 함께 쓴다

export type FabricInput = {
  name: string;
  stretch_type: string;
  stretch_x: string;
  stretch_y: string;
  thickness: string;
  color_desc: string;
  pattern_desc: string;
  swatch: string;
  is_active: boolean;
  needs_review: boolean;
  note: string;
};
export type FabricResult = { ok?: string; error?: string };

const pct = (v: string, label: string) => {
  if (v.trim() === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 99) throw new Error(`${label}은 0~99% 사이로 입력해 주세요.`);
  return Math.round(n * 10) / 10;
};

export async function saveFabric(input: FabricInput, id: string | null): Promise<FabricResult> {
  await requireStaff();
  try {
    const name = input.name.trim().slice(0, 60);
    if (!name) return { error: "원단 이름을 적어 주세요." };
    const stretch = ["stretch", "low", "none"].includes(input.stretch_type) ? input.stretch_type : null;
    const swatch = input.swatch.trim();
    if (swatch && !/^#[0-9a-f]{6}$/i.test(swatch)) return { error: "화면 색은 #F2C6D3 처럼 적어 주세요." };
    const row = {
      name,
      stretch_type: stretch,
      stretch_x: pct(input.stretch_x, "가로 신축률"),
      stretch_y: pct(input.stretch_y, "세로 신축률"),
      thickness: input.thickness.trim().slice(0, 20) || null,
      color_desc: input.color_desc.trim().slice(0, 80) || null,
      pattern_desc: input.pattern_desc.trim().slice(0, 120) || null,
      swatch: swatch || null,
      is_active: !!input.is_active,
      needs_review: !!input.needs_review,
      note: input.note.trim().slice(0, 200) || null,
      updated_at: new Date().toISOString(),
    };
    const r = id ? await db().from("mlv_fabrics").update(row).eq("id", id) : await db().from("mlv_fabrics").insert(row);
    if (r.error?.code === "23505") return { error: `이미 있는 원단 이름입니다: ${name}` };
    must(r, "원단 저장");
    revalidatePath("/settings/fabrics");
    return { ok: "저장했어요." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "저장하지 못했습니다." };
  }
}
