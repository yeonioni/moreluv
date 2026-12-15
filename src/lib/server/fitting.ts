import "server-only";
import { createHash } from "crypto";
import { db, must } from "./supabase";
import { getFabric, getSetting, logEvent } from "./repo";
import { ImageError, getObject, newObjectName, putObject, sanitizeImage, signedUrls } from "./image";
import { buildFitPrompt, cacheMaterial, DEFAULT_IMAGE_MODEL, FIT_DESIGNS, type FitInput } from "../fitting";
import type { Design } from "../pattern";
import type { Breed, Pet } from "../types";

// 1-3 가상 피팅 (MVP). OpenAI 이미지 편집 API 는 이 서버 모듈에서만 호출한다.
// 결과는 미리보기 이미지일 뿐 — 치수·패턴 계산에는 절대 쓰지 않는다.

export type FitConfig = { maxPerOrder: number };
export const DEFAULT_FIT_CONFIG: FitConfig = { maxPerOrder: 3 };
export const getFitConfig = () => getSetting<FitConfig>("fit_preview", DEFAULT_FIT_CONFIG);

export const fittingEnabled = () => !!process.env.OPENAI_API_KEY;
export const imageModel = () => process.env.OPENAI_IMAGE_MODEL?.trim() || DEFAULT_IMAGE_MODEL;

export type FitPreview = {
  id: string;
  design: Design;
  fabricName: string | null;
  sourceUrl: string | null;
  resultUrl: string | null;
  requestedBy: string | null;
  createdAt: string;
};
export type FitResult = { ok: true; preview: FitPreview; cached: boolean; left: number } | { ok: false; error: string };

type Row = {
  id: string;
  order_id: string;
  cache_key: string;
  source_path: string;
  result_path: string | null;
  design: Design;
  fabric_id: string | null;
  status: "done" | "failed";
  requested_by: string | null;
  created_at: string;
  fabric?: { name: string } | null;
};

export async function listPreviews(orderId: string): Promise<FitPreview[]> {
  const r = await db().from("mlv_fit_previews").select("*, fabric:mlv_fabrics(name)").eq("order_id", orderId).eq("status", "done").order("created_at", { ascending: false });
  if (r.error) return []; // 마이그레이션 전
  const rows = r.data as Row[];
  const urls = await signedUrls(rows.flatMap((x) => [x.source_path, x.result_path ?? ""]));
  return rows.map((x) => ({
    id: x.id,
    design: x.design,
    fabricName: x.fabric?.name ?? null,
    sourceUrl: urls[x.source_path] ?? null,
    resultUrl: x.result_path ? (urls[x.result_path] ?? null) : null,
    requestedBy: x.requested_by,
    createdAt: x.created_at,
  }));
}

/** 남은 생성 횟수 (캐시 재사용은 횟수를 쓰지 않는다) */
export async function previewsLeft(orderId: string): Promise<number> {
  const [cfg, r] = await Promise.all([getFitConfig(), db().from("mlv_fit_previews").select("id", { count: "exact", head: true }).eq("order_id", orderId).eq("status", "done")]);
  return Math.max(0, cfg.maxPerOrder - (r.count ?? 0));
}

class FitError extends Error {}

/** OpenAI 이미지 편집 호출 → PNG 바이트 */
async function callImageEdit(png: Uint8Array, prompt: string, model: string): Promise<Uint8Array> {
  const fd = new FormData();
  fd.append("model", model);
  fd.append("prompt", prompt);
  fd.append("n", "1");
  fd.append("image", new Blob([new Uint8Array(png)], { type: "image/png" }), "dog.png");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 150_000);
  try {
    const res = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: fd,
      signal: ctrl.signal,
    });
    const j = (await res.json().catch(() => null)) as { data?: { b64_json?: string; url?: string }[]; error?: { message?: string; code?: string } } | null;
    if (!res.ok || !j?.data?.[0]) {
      console.error(`[fitting] OpenAI ${res.status}: ${j?.error?.message ?? "응답 없음"}`);
      if (j?.error?.code === "moderation_blocked") throw new FitError("이 사진으로는 미리보기를 만들 수 없어요. 강아지만 나온 다른 사진으로 시도해 주세요.");
      if (res.status === 429) throw new FitError("지금 요청이 많아요. 잠시 후 다시 시도해 주세요.");
      throw new FitError("미리보기를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
    const d = j.data[0];
    if (d.b64_json) return new Uint8Array(Buffer.from(d.b64_json, "base64"));
    if (d.url) return new Uint8Array(await (await fetch(d.url)).arrayBuffer());
    throw new FitError("미리보기를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
  } catch (e) {
    if (e instanceof FitError) throw e;
    console.error("[fitting] 호출 실패", e);
    throw new FitError(ctrl.signal.aborted ? "시간이 너무 오래 걸려요. 잠시 후 다시 시도해 주세요." : "미리보기를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
  } finally {
    clearTimeout(t);
  }
}

/**
 * 가상 피팅 미리보기 생성.
 * photo: 새로 올린 사진(바이트) 또는 이 주문에 이미 올라간 원본 경로(sourcePath)
 */
export async function generatePreview(
  order: { id: string; pet: Pet & { breed: Breed | null } },
  input: { photo?: Uint8Array; sourcePath?: string; design: string; fabricId: string | null },
  actor: string,
): Promise<FitResult> {
  try {
    if (!fittingEnabled()) return { ok: false, error: "가상 피팅을 사용할 수 없어요." };
    const design = (FIT_DESIGNS as string[]).includes(input.design) ? (input.design as Design) : null;
    if (!design) return { ok: false, error: "디자인을 골라 주세요." };
    const fabric = input.fabricId && /^[0-9a-f-]{36}$/i.test(input.fabricId) ? await getFabric(input.fabricId) : null;

    // 원본: EXIF 제거·1024px PNG (편집 API 입력)
    let png: Uint8Array;
    if (input.photo) png = (await sanitizeImage(input.photo, { maxSide: 1024, format: "png" })).data;
    else if (input.sourcePath?.startsWith(`orders/${order.id}/fit/`)) png = await getObject(input.sourcePath);
    else return { ok: false, error: "강아지 사진을 올려 주세요." };

    const model = imageModel();
    const fit: FitInput = {
      design,
      fabric: fabric ? { name: fabric.name, colorDesc: fabric.color_desc, patternDesc: fabric.pattern_desc, stretchType: fabric.stretch_type, thickness: fabric.thickness } : null,
      breed: order.pet.breed?.name_en ?? order.pet.breed?.name_ko ?? order.pet.breed_text,
      coat: order.pet.coat,
    };
    const photoHash = createHash("sha256").update(png).digest("hex");
    const cacheKey = createHash("sha256").update(cacheMaterial(photoHash, fit, fabric?.id ?? null, model)).digest("hex");

    // 캐시: 같은 입력이면 저장된 결과 재사용 (횟수 차감 없음)
    const hit = (await db().from("mlv_fit_previews").select("id").eq("order_id", order.id).eq("cache_key", cacheKey).eq("status", "done").limit(1)).data as { id: string }[] | null;
    if (hit?.length) {
      const p = (await listPreviews(order.id)).find((x) => x.id === hit[0].id)!;
      return { ok: true, preview: p, cached: true, left: await previewsLeft(order.id) };
    }
    const left = await previewsLeft(order.id);
    if (left <= 0) return { ok: false, error: `이 주문은 미리보기를 ${(await getFitConfig()).maxPerOrder}번까지 만들 수 있어요. 이미 만든 미리보기를 확인해 주세요.` };

    const sourcePath = input.sourcePath ?? (await putObject(`orders/${order.id}/fit/${newObjectName("src", "png")}`, png, "image/png"));
    const prompt = buildFitPrompt(fit);
    let out: Uint8Array;
    try {
      out = await callImageEdit(png, prompt, model);
    } catch (e) {
      await db().from("mlv_fit_previews").insert({ order_id: order.id, cache_key: cacheKey, source_path: sourcePath, design, fabric_id: fabric?.id ?? null, model, prompt, status: "failed", error: (e as Error).message, requested_by: actor });
      throw e;
    }
    const resultPath = await putObject(`orders/${order.id}/fit/${newObjectName("out", "png")}`, out, "image/png");
    const row = must(
      await db()
        .from("mlv_fit_previews")
        .insert({ order_id: order.id, cache_key: cacheKey, source_path: sourcePath, result_path: resultPath, design, fabric_id: fabric?.id ?? null, model, prompt, status: "done", requested_by: actor })
        .select("id")
        .single(),
      "미리보기 저장",
    ) as { id: string };
    await logEvent(order.id, "note", `가상 피팅 미리보기 생성 (${design}${fabric ? ` · ${fabric.name}` : ""})`, actor);
    const p = (await listPreviews(order.id)).find((x) => x.id === row.id)!;
    return { ok: true, preview: p, cached: false, left: left - 1 };
  } catch (e) {
    if (e instanceof FitError || e instanceof ImageError) return { ok: false, error: e.message };
    console.error("[fitting] 실패", e);
    return { ok: false, error: "미리보기를 만들지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
}
