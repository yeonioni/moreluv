"use server";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/server/session";
import { db, must } from "@/lib/server/supabase";

// S12 측정 가이드 관리 — 부위별 그림·문구 (보호자 측정 마법사에 그대로 노출)

export type GuideInput = {
  part_key: string;
  title: string;
  description: string;
  mistakes: string; // 한 줄에 하나
  image_path: string;
  video_url: string;
  sort_order: number;
  is_active: boolean;
};

export type GuideActionState = { ok?: boolean; error?: string; key?: string };

const KEY_RE = /^[a-z][a-z0-9_]{1,31}$/;
const urlOk = (u: string) => !u || u.startsWith("/") || /^https?:\/\/\S+$/i.test(u);

function clean(g: GuideInput) {
  const part_key = String(g.part_key ?? "").trim().toLowerCase();
  const title = String(g.title ?? "").trim().slice(0, 40);
  const description = String(g.description ?? "").trim().slice(0, 500);
  const mistakes = String(g.mistakes ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((s) => s.slice(0, 120));
  const image_path = String(g.image_path ?? "").trim();
  const video_url = String(g.video_url ?? "").trim();
  const sort_order = Math.max(-999, Math.min(999, Math.round(Number(g.sort_order) || 0)));
  if (!KEY_RE.test(part_key)) throw new Error("부위 키는 영문 소문자로 시작하는 2~32자 (소문자·숫자·_) 로 적어 주세요. 예: waist, leg_front");
  if (!title) throw new Error("부위 이름을 적어 주세요.");
  if (!description) throw new Error("측정 위치 설명을 적어 주세요.");
  if (!urlOk(image_path)) throw new Error("그림 경로는 /guides/neck.svg 처럼 / 로 시작하거나 https:// 주소여야 합니다.");
  if (video_url && !/^https?:\/\/\S+$/i.test(video_url)) throw new Error("영상 주소는 https:// 로 시작해야 합니다.");
  return {
    part_key,
    title,
    description,
    mistakes,
    image_path: image_path || null,
    video_url: video_url || null,
    sort_order,
    is_active: !!g.is_active,
    updated_at: new Date().toISOString(),
  };
}

/** 저장: isNew 면 새 부위 추가(키 중복 불가), 아니면 part_key 기준 갱신(없으면 생성 — 기본 가이드를 처음 저장할 때) */
export async function saveGuide(input: GuideInput, isNew: boolean): Promise<GuideActionState> {
  await requireStaff();
  try {
    const row = clean(input);
    if (isNew) {
      const r = await db().from("mlv_measure_guides").insert(row);
      if (r.error?.code === "23505") return { error: `이미 있는 부위 키입니다: ${row.part_key}` };
      must(r, "가이드 추가");
    } else {
      must(await db().from("mlv_measure_guides").upsert(row, { onConflict: "part_key" }), "가이드 저장");
    }
    revalidatePath("/settings/guides");
    return { ok: true, key: row.part_key };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "저장하지 못했습니다." };
  }
}

// ───────── 견종별 측정 팁 (1-1) ─────────

export type TipInput = { id?: string | null; breed_name: string; part_key: string; tip: string; sort_order: number; is_active: boolean };

export async function saveBreedTip(t: TipInput): Promise<GuideActionState> {
  await requireStaff();
  try {
    const breed_name = String(t.breed_name ?? "").trim().slice(0, 40);
    const part_key = String(t.part_key ?? "").trim().toLowerCase();
    const tip = String(t.tip ?? "").trim().slice(0, 160);
    if (!breed_name) return { error: "견종을 적어 주세요." };
    if (!KEY_RE.test(part_key)) return { error: "부위를 골라 주세요." };
    if (!tip) return { error: "팁 문구를 적어 주세요." };
    const row = { breed_name, part_key, tip, sort_order: Math.round(Number(t.sort_order) || 0), is_active: !!t.is_active, updated_at: new Date().toISOString() };
    const r = t.id ? await db().from("mlv_breed_tips").update(row).eq("id", t.id) : await db().from("mlv_breed_tips").insert(row);
    if (r.error?.code === "23505") return { error: "같은 견종·부위에 같은 팁이 이미 있습니다." };
    must(r, "견종 팁 저장");
    revalidatePath("/settings/guides");
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "저장하지 못했습니다." };
  }
}

export async function deleteBreedTip(id: string): Promise<GuideActionState> {
  await requireStaff();
  try {
    must(await db().from("mlv_breed_tips").delete().eq("id", id), "견종 팁 삭제");
    revalidatePath("/settings/guides");
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "삭제하지 못했습니다." };
  }
}
