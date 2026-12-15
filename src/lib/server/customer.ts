import "server-only";
import { db, must } from "./supabase";
import { addMeasurement, getOrderByToken, logEvent } from "./repo";
import type { Breed, Measurement, MeasureGuide, Order, Pet, Validation } from "../types";
import type { Coat, Grade, Part, ValidationResult } from "../validation";
import {
  CM_RANGE,
  CORE_PARTS,
  MAX_REMEASURE,
  WEIGHT_RANGE,
  type BreedTip,
  type CustomerView,
  type FittingView,
  type PhotoResult,
  type PublicGuide,
  type SubmitBody,
  type SubmitResult,
} from "@/app/m/[token]/shared";
import { fittingEnabled, previewsLeft } from "./fitting";
import { listFabrics } from "./repo";
import { ImageError, newObjectName, putObject, sanitizeImage, signedUrls } from "./image";

// 보호자 측정 링크(F10) 서버 로직. 주문 id 는 절대 클라이언트에서 받지 않고 항상 토큰으로 찾는다.

// ───────────────── 측정 가이드 ─────────────────

/** mlv_measure_guides 가 비어 있을 때 쓰는 PRD F10 초안 */
export const DEFAULT_GUIDES: Omit<MeasureGuide, "id">[] = [
  {
    part_key: "neck",
    title: "목둘레",
    description: "목줄이 닿는 위치, 목의 가장 아래쪽(어깨와 만나는 곳)을 한 바퀴 재 주세요.",
    mistakes: ["머리 쪽(귀 아래)에서 재면 작게 나와요", "줄자를 너무 조이지 마세요 — 손가락 1개 들어갈 정도"],
    image_path: "/guides/neck.jpg",
    video_url: null,
    sort_order: 1,
    is_active: true,
  },
  {
    part_key: "chest",
    title: "가슴둘레",
    description: "앞다리 바로 뒤, 가슴에서 가장 굵은 곳을 한 바퀴 재 주세요.",
    mistakes: ["배 쪽(허리)에서 재면 작게 나와요", "털이 많으면 살짝 눌러서 몸에 붙인 상태로 재 주세요"],
    image_path: "/guides/chest.jpg",
    video_url: null,
    sort_order: 2,
    is_active: true,
  },
  {
    part_key: "back",
    title: "등길이",
    description: "목 뒤 뼈(목둘레 잰 위치)부터 꼬리가 시작되는 곳까지 등을 따라 재 주세요.",
    mistakes: ["꼬리 끝까지 재면 길게 나와요", "머리부터 재지 마세요 — 목 뒤에서 시작해요"],
    image_path: "/guides/back.jpg",
    video_url: null,
    sort_order: 3,
    is_active: true,
  },
];

/** 관리 화면용: 전체 가이드 (비활성 포함) */
export async function listGuides(): Promise<MeasureGuide[]> {
  const rows = must(await db().from("mlv_measure_guides").select("*").order("sort_order").order("part_key"), "측정 가이드 조회") as MeasureGuide[];
  return rows.map((r) => ({ ...r, mistakes: r.mistakes ?? [] }));
}

const isCore = (k: string): k is Part => (CORE_PARTS as string[]).includes(k);
const safeUrl = (u: string | null) => (u && (u.startsWith("/") || /^https?:\/\//i.test(u)) ? u : null);

function toPublic(g: Omit<MeasureGuide, "id">): PublicGuide {
  return {
    key: g.part_key,
    title: g.title,
    description: g.description,
    mistakes: (g.mistakes ?? []).filter(Boolean).slice(0, 2),
    image: safeUrl(g.image_path) ?? (isCore(g.part_key) ? `/guides/${g.part_key}.jpg` : null),
    video: safeUrl(g.video_url),
    core: isCore(g.part_key),
  };
}

/** 보호자 마법사용: 활성 가이드. 필수 3부위는 비활성이거나 없어도 기본 문구로 항상 포함 */
export async function activeGuides(): Promise<PublicGuide[]> {
  let rows: MeasureGuide[] = [];
  try {
    rows = await listGuides();
  } catch (e) {
    console.error("[customer] 가이드 조회 실패 — 기본 가이드 사용", e);
  }
  const active = rows.filter((r) => r.is_active);
  const out = active.map(toPublic);
  for (const d of DEFAULT_GUIDES) {
    if (!out.some((g) => g.key === d.part_key)) {
      const saved = rows.find((r) => r.part_key === d.part_key);
      out.push(toPublic(saved ? { ...saved, is_active: true } : d));
    }
  }
  const order = new Map(rows.map((r) => [r.part_key, r.sort_order]));
  const sortOf = (k: string) => order.get(k) ?? DEFAULT_GUIDES.find((d) => d.part_key === k)?.sort_order ?? 99;
  return out.sort((a, b) => sortOf(a.key) - sortOf(b.key));
}

// ───────────────── 견종별 팁 (1-1) ─────────────────

export type BreedTipRow = { id: string; breed_name: string; part_key: string; tip: string; sort_order: number; is_active: boolean };

export async function listBreedTips(): Promise<BreedTipRow[]> {
  const r = await db().from("mlv_breed_tips").select("*").order("breed_name").order("part_key").order("sort_order");
  if (r.error) {
    console.error("[customer] 견종 팁 조회 실패:", r.error.message);
    return [];
  }
  return r.data as BreedTipRow[];
}

async function activeTips(): Promise<BreedTip[]> {
  return (await listBreedTips()).filter((t) => t.is_active).map((t) => ({ breed: t.breed_name, part: t.part_key, tip: t.tip }));
}

// ───────────────── 토큰 → 주문 ─────────────────

type TokenOrder = Order & { pet: Pet & { breed: Breed | null } };
type MWithV = Measurement & { validations: Validation[] };

type Resolved =
  | { kind: "invalid" }
  | { kind: "expired"; order: TokenOrder }
  | { kind: "ok"; order: TokenOrder };

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export async function resolveToken(token: string): Promise<Resolved> {
  if (!TOKEN_RE.test(token)) return { kind: "invalid" };
  const r = await getOrderByToken(token);
  if (!r) return { kind: "invalid" };
  return r.expired ? { kind: "expired", order: r.order } : { kind: "ok", order: r.order };
}

async function measurementsOf(orderId: string): Promise<MWithV[]> {
  const rows = must(
    await db().from("mlv_measurements").select("*, validations:mlv_validations(*)").eq("order_id", orderId).order("created_at"),
    "실측값 조회",
  ) as MWithV[];
  rows.forEach((m) => m.validations.sort((a, b) => a.created_at.localeCompare(b.created_at)));
  return rows;
}

/** 재측정할 부위: 판정이 재측정인 부위 + 보정 추천값이 있는 부위 */
export function remeasurePartsOf(v: Pick<Validation, "details" | "suggested">): Part[] {
  const d = v.details as ValidationResult | null;
  const s = new Set<Part>(Object.keys(v.suggested ?? d?.suggested ?? {}).filter(isCore));
  d?.parts?.filter((p) => p.grade === "remeasure").forEach((p) => s.add(p.part));
  const out = CORE_PARTS.filter((p) => s.has(p));
  return out.length ? out : [...CORE_PARTS];
}

type CustomerState = {
  submitted: boolean;
  latest: MWithV | null;
  latestValidation: Validation | null;
  remeasureLeft: number;
  canSubmit: boolean;
  phase: "new" | "remeasure" | "done";
  closed: boolean;
};

function customerState(order: Order, ms: MWithV[]): CustomerState {
  const mine = ms.filter((m) => m.source === "customer_link" || m.source === "remeasure");
  const latest = mine[mine.length - 1] ?? null;
  const latestValidation = latest?.validations[latest.validations.length - 1] ?? null;
  const used = mine.filter((m) => m.source === "remeasure").length;
  const remeasureLeft = Math.max(0, MAX_REMEASURE - used);
  const editable = order.status === "input" || order.status === "validate";
  const submitted = !!order.customer_submitted_at || mine.length > 0;
  // 대표님이 이미 판단(진행/수정)했으면 재측정 요청은 끝난 것으로 본다
  const wantsRemeasure = latestValidation?.grade === "remeasure" && !latestValidation.decision && remeasureLeft > 0;
  if (!submitted) return { submitted, latest, latestValidation, remeasureLeft, canSubmit: editable, phase: "new", closed: !editable };
  if (editable && wantsRemeasure) return { submitted, latest, latestValidation, remeasureLeft, canSubmit: true, phase: "remeasure", closed: false };
  return { submitted, latest, latestValidation, remeasureLeft, canSubmit: false, phase: "done", closed: false };
}

const extraParts = (m: Measurement | null): Record<string, number> => {
  const p = (m?.extra as { parts?: Record<string, number> } | undefined)?.parts;
  return p && typeof p === "object" ? p : {};
};

/** 1-3 가상 피팅 — OPENAI_API_KEY 가 없으면 null (버튼 숨김) */
async function fittingView(orderId: string): Promise<FittingView | null> {
  if (!fittingEnabled()) return null;
  return {
    enabled: true,
    left: await previewsLeft(orderId),
    fabrics: (await listFabrics({ activeOnly: true })).map((f) => ({ id: f.id, name: f.name, swatch: f.swatch })),
  };
}

/** 보호자 화면에 보여줄 요약. 내부 판정 수치(z-score 등)·연락처는 넣지 않는다. */
export async function customerView(token: string): Promise<CustomerView> {
  const r = await resolveToken(token);
  if (r.kind === "invalid") return { kind: "invalid" };
  const o = r.order;
  if (r.kind === "expired") return { kind: "expired", petName: o.pet.name };
  if (o.status === "canceled") return { kind: "closed", petName: o.pet.name, submittedAt: o.customer_submitted_at };
  const [ms, guides, tips] = await Promise.all([measurementsOf(o.id), activeGuides(), activeTips()]);
  const st = customerState(o, ms);
  if (st.closed) return { kind: "closed", petName: o.pet.name, submittedAt: o.customer_submitted_at, fitting: o.customer_submitted_at ? await fittingView(o.id) : null };
  const anyM = st.latest ?? ms[ms.length - 1] ?? null;
  const values: Partial<Record<string, number>> = st.latest
    ? { neck: Number(st.latest.neck_cm), chest: Number(st.latest.chest_cm), back: Number(st.latest.back_cm), ...extraParts(st.latest) }
    : {};
  return {
    kind: "open",
    petName: o.pet.name,
    breed: o.pet.breed?.name_ko ?? o.pet.breed_text ?? "",
    sex: o.pet.sex,
    coat: o.pet.coat,
    weightKg: anyM ? Number(anyM.weight_kg) : null,
    values,
    guides,
    submittedAt: o.customer_submitted_at,
    phase: st.phase,
    remeasureParts: st.phase === "remeasure" && st.latestValidation ? remeasurePartsOf(st.latestValidation) : [],
    message: st.phase === "remeasure" ? (st.latestValidation?.customer_message ?? null) : null,
    remeasureLeft: st.remeasureLeft,
    tips,
    fitting: await fittingView(o.id),
  };
}

// ───────────────── 측정 사진 업로드 (1-1, 선택) ─────────────────

const PART_RE = /^[a-z][a-z0-9_]{1,31}$/;
export const photoPrefix = (orderId: string) => `orders/${orderId}/measure/`;

/** 부위별 측정 사진 1장 — EXIF 제거·크기 제한 후 Storage 에 저장하고 경로를 돌려준다 (제출 시 주문에 연결) */
export async function uploadMeasurePhoto(token: string, part: string, bytes: Uint8Array): Promise<PhotoResult> {
  try {
    const r = await resolveToken(token);
    if (r.kind !== "ok") return { ok: false, error: "링크를 사용할 수 없어요." };
    if (!PART_RE.test(part)) return { ok: false, error: "잘못된 부위예요." };
    if (!["input", "validate"].includes(r.order.status)) return { ok: false, error: "이미 제출이 끝난 링크예요." };
    const img = await sanitizeImage(bytes, { maxSide: 1600 });
    const path = await putObject(`${photoPrefix(r.order.id)}${newObjectName(part)}`, img.data, img.contentType);
    const urls = await signedUrls([path], 1800);
    return { ok: true, path, url: urls[path] ?? null };
  } catch (e) {
    if (e instanceof ImageError) return { ok: false, error: e.message };
    console.error("[customer] 사진 업로드 실패", e);
    return { ok: false, error: "사진을 올리지 못했어요. 잠시 후 다시 시도해 주세요." };
  }
}

// ───────────────── 제출 ─────────────────

class InputError extends Error {}

const num = (v: unknown, [lo, hi]: [number, number], label: string) => {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < lo || n > hi) throw new InputError(`${label} 값을 확인해 주세요 (${lo}~${hi}).`);
  return Math.round(n * 10) / 10;
};
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const counts = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (v && typeof v === "object") {
    for (const [k, n] of Object.entries(v).slice(0, 20)) {
      if (/^[a-z0-9_]{1,32}$/.test(k) && typeof n === "number" && Number.isFinite(n)) out[k] = Math.max(0, Math.min(99, Math.round(n)));
    }
  }
  return out;
};

/** 견종 텍스트가 바뀌면 견종 DB 이름과 맞춰 본다 */
async function syncPet(pet: TokenOrder["pet"], input: SubmitBody["pet"]): Promise<string[]> {
  const changes: string[] = [];
  const patch: Partial<Pet> = {};
  const name = str(input.name, 40);
  if (name && name !== pet.name) {
    patch.name = name;
    changes.push(`이름 ${pet.name}→${name}`);
  }
  const breed = str(input.breed, 40);
  const curBreed = pet.breed?.name_ko ?? pet.breed_text ?? "";
  if (breed && breed !== curBreed) {
    const found = must(await db().from("mlv_breeds").select("id, name_ko").ilike("name_ko", breed.replace(/[%_]/g, "")).limit(1), "견종 조회") as {
      id: string;
      name_ko: string;
    }[];
    patch.breed_id = found[0]?.id ?? null;
    patch.breed_text = found[0] ? null : breed;
    changes.push(`견종 ${curBreed || "-"}→${breed}${found[0] ? "" : " (견종 DB에 없음)"}`);
  }
  const sex = input.sex === "m" || input.sex === "f" ? input.sex : null;
  if (sex && sex !== pet.sex) {
    patch.sex = sex;
    changes.push(`성별 ${sex === "m" ? "남아" : "여아"}`);
  }
  const coat: Coat | null = input.coat === "short" || input.coat === "long" || input.coat === "double" ? input.coat : null;
  if (coat && coat !== pet.coat) {
    patch.coat = coat;
    changes.push(`모질 ${coat === "short" ? "단모" : coat === "long" ? "장모" : "이중모"}`);
  }
  if (Object.keys(patch).length) must(await db().from("mlv_pets").update(patch).eq("id", pet.id), "반려견 정보 저장");
  return changes;
}

export async function submitCustomer(token: string, raw: unknown): Promise<SubmitResult> {
  try {
    const r = await resolveToken(token);
    if (r.kind === "invalid") return { ok: false, error: "링크를 찾을 수 없어요. 받은 링크를 다시 확인해 주세요." };
    if (r.kind === "expired") return { ok: false, error: "링크 사용 기간이 지났어요. 몰럽에 새 링크를 요청해 주세요." };
    const o = r.order;
    const ms = await measurementsOf(o.id);
    const st = customerState(o, ms);
    if (!st.canSubmit) return { ok: false, error: "이미 제출이 완료된 링크예요. 수정이 필요하면 몰럽에 문의해 주세요." };

    const b = (raw ?? {}) as Partial<SubmitBody>;
    const vals = (b.values ?? {}) as Record<string, unknown>;
    const weightKg = num(b.weightKg, WEIGHT_RANGE, "체중");
    const neck = num(vals.neck, CM_RANGE, "목둘레");
    const chest = num(vals.chest, CM_RANGE, "가슴둘레");
    const back = num(vals.back, CM_RANGE, "등길이");
    // 추가 부위(허리둘레 등)는 활성 가이드에 있는 것만 받는다
    const guides = await activeGuides();
    const parts: Record<string, number> = {};
    for (const g of guides) {
      if (g.core || vals[g.key] == null || vals[g.key] === "") continue;
      parts[g.key] = num(vals[g.key], CM_RANGE, g.title);
    }
    // 측정 사진: 이 주문 폴더에 올라간 경로만 받는다
    const photos: Record<string, string> = {};
    if (b.photos && typeof b.photos === "object") {
      for (const [k, v] of Object.entries(b.photos).slice(0, 10)) {
        if (PART_RE.test(k) && typeof v === "string" && v.startsWith(photoPrefix(o.id)) && /^[A-Za-z0-9/_.-]{1,200}$/.test(v)) photos[k] = v;
      }
    }
    const meta = (b.meta ?? {}) as Partial<SubmitBody["meta"]>;
    const overrides = counts(meta.overrides);
    const warnings = counts(meta.warnings);
    const overrideCount = Object.values(overrides).reduce((a, n) => a + n, 0);

    const changes = await syncPet(o.pet, {
      name: str(b.pet?.name, 40),
      breed: str(b.pet?.breed, 40),
      sex: b.pet?.sex ?? null,
      coat: b.pet?.coat ?? null,
    });

    // 출처는 서버가 정한다: 재측정 요청 상태에서 낸 것이면 remeasure
    const source = st.phase === "remeasure" ? "remeasure" : "customer_link";
    const extra: Record<string, unknown> = {
      wizard: true,
      parts,
      ...(Object.keys(photos).length ? { photos } : {}),
      overrides,
      override_count: overrideCount,
      range_warnings: warnings,
      ...(source === "remeasure" && st.latest ? { remeasure_of: st.latest.id, remeasure_parts: st.latestValidation ? remeasurePartsOf(st.latestValidation) : [] } : {}),
    };
    const { validation, measurement } = await addMeasurement(o.id, { weightKg, neck, chest, back }, source, null, { extra });
    if (Object.keys(photos).length) must(await db().from("mlv_measurements").update({ photos: Object.values(photos) }).eq("id", measurement.id), "측정 사진 연결");
    must(await db().from("mlv_orders").update({ customer_submitted_at: new Date().toISOString() }).eq("id", o.id), "제출 시각 저장");
    await logEvent(
      o.id,
      "customer_submit",
      [
        source === "remeasure" ? "보호자 재측정 제출" : "보호자 측정 제출",
        `${neck}/${chest}/${back}cm · ${weightKg}kg`,
        overrideCount ? `범위 경고 무시 ${overrideCount}회` : "",
        Object.keys(photos).length ? `측정 사진 ${Object.keys(photos).length}장` : "",
        changes.length ? `정보 수정: ${changes.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      "보호자",
    );

    const grade = validation.grade as Grade;
    const left = MAX_REMEASURE - ms.filter((m) => m.source === "remeasure").length - (source === "remeasure" ? 1 : 0);
    const again = grade === "remeasure" && left > 0;
    return {
      ok: true,
      grade,
      next: again ? "remeasure" : "done",
      remeasureParts: again ? remeasurePartsOf(validation) : [],
      message: again ? validation.customer_message : null,
      remeasureLeft: Math.max(0, left),
    };
  } catch (e) {
    if (e instanceof InputError) return { ok: false, error: e.message };
    console.error("[customer] 제출 실패", e);
    return { ok: false, error: "제출 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요." };
  }
}

