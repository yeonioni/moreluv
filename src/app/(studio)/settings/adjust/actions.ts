"use server";
import { revalidatePath } from "next/cache";
import { db, must } from "@/lib/server/supabase";
import { requireStaff } from "@/lib/server/session";
import { getActiveRules } from "@/lib/server/repo";
import { checkAdjustSet, type AdjustRule, type AdjustRuleSet } from "@/lib/adjust";
import type { Coat } from "@/lib/validation";

export type Result = { ok?: string; error?: string; id?: string };
const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e));

const SEXES = ["m", "f"] as const;
const COATS: Coat[] = ["short", "long", "double"];
const STRETCH = ["stretch", "low", "none"] as const;
const list = (v: unknown, max = 20) =>
  Array.isArray(v)
    ? v
        .map((x) => String(x ?? "").trim())
        .filter(Boolean)
        .slice(0, max)
        .map((x) => x.slice(0, 40))
    : [];

/** 클라이언트에서 온 규칙을 허용된 필드·값만 남겨 정리 */
function clean(set: AdjustRuleSet): AdjustRuleSet {
  return {
    rules: (set.rules ?? []).slice(0, 100).map((r): AdjustRule => {
      const w = r.when ?? {};
      const minStretch = w.minStretchPct == null || (w.minStretchPct as unknown) === "" ? undefined : Number(w.minStretchPct);
      return {
        id: String(r.id ?? "").trim().slice(0, 40),
        name: String(r.name ?? "").trim().slice(0, 60),
        tag: String(r.tag ?? "").trim().slice(0, 12),
        reason: String(r.reason ?? "").trim().slice(0, 200),
        enabled: !!r.enabled,
        needsReview: !!r.needsReview,
        when: {
          ...(list(w.sex).filter((x) => (SEXES as readonly string[]).includes(x)).length ? { sex: list(w.sex).filter((x) => (SEXES as readonly string[]).includes(x)) as ("m" | "f")[] } : {}),
          ...(list(w.coats).filter((x) => (COATS as string[]).includes(x)).length ? { coats: list(w.coats).filter((x) => (COATS as string[]).includes(x)) as Coat[] } : {}),
          ...(list(w.bodyTypes).length ? { bodyTypes: list(w.bodyTypes) } : {}),
          ...(list(w.breeds).length ? { breeds: list(w.breeds) } : {}),
          ...(list(w.stretch).filter((x) => (STRETCH as readonly string[]).includes(x)).length
            ? { stretch: list(w.stretch).filter((x) => (STRETCH as readonly string[]).includes(x)) as (typeof STRETCH)[number][] }
            : {}),
          ...(minStretch != null && Number.isFinite(minStretch) ? { minStretchPct: Math.max(0, Math.min(100, minStretch)) } : {}),
        },
        effects: (r.effects ?? []).slice(0, 10).map((e) => ({
          target: String(e.target ?? "").trim(),
          op: e.op === "mul" ? "mul" : "add",
          value: Math.round(Number(e.value) * 1000) / 1000,
        })),
      };
    }),
  };
}

async function activate(id: string) {
  must(await db().from("mlv_adjust_rules").update({ is_active: false }).eq("is_active", true), "활성 버전 해제");
  must(await db().from("mlv_adjust_rules").update({ is_active: true }).eq("id", id), "버전 적용");
}

/** 수정한 보정 규칙을 새 버전으로 저장 (기존 버전은 그대로 → 주문은 생성 당시 버전 유지) */
export async function saveAdjustVersion(input: { rules: AdjustRuleSet; note: string; activate: boolean; baseId: string | null }): Promise<Result> {
  const actor = await requireStaff();
  const set = clean(input.rules);
  const sizeRules = await getActiveRules();
  const bad = checkAdjustSet(set, sizeRules.rules);
  if (bad) return { error: bad };
  try {
    if (input.baseId) {
      const base = must(await db().from("mlv_adjust_rules").select("rules").eq("id", input.baseId).maybeSingle(), "기준 버전 조회") as { rules: AdjustRuleSet } | null;
      if (base && JSON.stringify(clean(base.rules)) === JSON.stringify(set)) return { error: "기준 버전과 달라진 규칙이 없습니다." };
    }
    const last = must(await db().from("mlv_adjust_rules").select("version").order("version", { ascending: false }).limit(1), "버전 조회") as { version: number }[];
    const version = (last[0]?.version ?? 0) + 1;
    const row = must(
      await db()
        .from("mlv_adjust_rules")
        .insert({ version, rules: set, is_active: false, note: input.note.trim() || null, created_by: actor })
        .select("id")
        .single(),
      "새 버전 저장",
    ) as { id: string };
    if (input.activate) await activate(row.id);
    revalidatePath("/settings/adjust");
    return { id: row.id, ok: `v${version} 저장${input.activate ? " · 적용 완료 (새 주문부터 사용)" : " (아직 적용 안 함)"}` };
  } catch (e) {
    return { error: errMsg(e) };
  }
}

export async function activateAdjustVersion(id: string): Promise<Result> {
  await requireStaff();
  try {
    await activate(id);
    revalidatePath("/settings/adjust");
    return { ok: "적용했습니다. 새 주문부터 이 버전을 사용합니다." };
  } catch (e) {
    return { error: errMsg(e) };
  }
}
