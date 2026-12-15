import "server-only";
import { randomBytes } from "crypto";
import { db, must } from "./supabase";
import { explainValidation } from "./llm";
import { DEFAULT_RULESET } from "../sizing";
import { DEFAULT_PATTERN_PARAMS, DEFAULT_SEAMS, type Design, type SeamConfig } from "../pattern";
import { coatAllowance, DEFAULT_ADJUST_RULES, type AdjustContext } from "../adjust";
import { DEFAULT_CONFIG, validate, type Coat, type Sample, type ValidationConfig } from "../validation";
import type {
  AdjustVersion,
  Breed,
  Fabric,
  Fitting,
  Measurement,
  MeasurementSource,
  Order,
  OrderEvent,
  OrderStatus,
  PatternRow,
  Pet,
  RuleVersion,
  Validation,
} from "../types";
import { STATUS_LABEL } from "../types";

// ───────────────── 설정·공식 ─────────────────

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const r = await db().from("mlv_settings").select("value").eq("key", key).maybeSingle();
  const v = must(r, "설정 조회") as { value: T } | null;
  if (!v) return fallback;
  // 객체면 기본값 위에 덮어써서 새 필드가 추가돼도 안전하게
  if (fallback && typeof fallback === "object" && !Array.isArray(fallback)) return { ...fallback, ...v.value };
  return v.value;
}

export async function putSetting(key: string, value: unknown, actor: string) {
  must(await db().from("mlv_settings").upsert({ key, value, updated_by: actor, updated_at: new Date().toISOString() }), "설정 저장");
}

export const getValidationConfig = () => getSetting<ValidationConfig>("validation_config", DEFAULT_CONFIG);
export const getSeams = () => getSetting<SeamConfig>("seams", DEFAULT_SEAMS);

/** 활성 공식 버전. 하나도 없으면 PRD 부록 A 기본 공식을 v1 로 만든다. */
export async function getActiveRules(): Promise<RuleVersion> {
  const r = await db().from("mlv_size_rules").select("*").eq("is_active", true).maybeSingle();
  const row = must(r, "공식 조회") as RuleVersion | null;
  if (row) return row;
  const ins = await db()
    .from("mlv_size_rules")
    .insert({ version: 1, rules: DEFAULT_RULESET, pattern_params: DEFAULT_PATTERN_PARAMS, is_active: true, note: "PRD 부록 A 기본 공식 (엑셀 시트 1)", created_by: "system" })
    .select("*")
    .single();
  return must(ins, "기본 공식 생성") as RuleVersion;
}

export async function getRuleVersion(id: string | null): Promise<RuleVersion> {
  if (!id) return getActiveRules();
  const r = must(await db().from("mlv_size_rules").select("*").eq("id", id).maybeSingle(), "공식 조회") as RuleVersion | null;
  return r ?? getActiveRules();
}

// ───────────────── 2-2 보정 규칙·원단 ─────────────────

const DEFAULT_ADJUST_VERSION: AdjustVersion = {
  id: null,
  version: 0,
  rules: DEFAULT_ADJUST_RULES,
  is_active: true,
  note: "기본 가안 (DB 마이그레이션 00138 전)",
  created_by: "system",
  created_at: new Date(0).toISOString(),
};

/** 활성 보정 규칙 버전. 없으면 가안을 v1 로 만든다. 테이블이 없으면(마이그레이션 전) 메모리 기본값 */
export async function getActiveAdjust(): Promise<AdjustVersion> {
  const r = await db().from("mlv_adjust_rules").select("*").eq("is_active", true).maybeSingle();
  if (r.error) {
    console.error("[adjust] 규칙 조회 실패 — 기본 가안 사용:", r.error.message);
    return DEFAULT_ADJUST_VERSION;
  }
  if (r.data) return r.data as AdjustVersion;
  const ins = await db()
    .from("mlv_adjust_rules")
    .insert({ version: 1, rules: DEFAULT_ADJUST_RULES, is_active: true, note: "초기 가안 (모두 대표님 확인 필요)", created_by: "system" })
    .select("*")
    .single();
  if (ins.error?.code === "23505") return getActiveAdjust(); // 동시 생성
  return must(ins, "기본 보정 규칙 생성") as AdjustVersion;
}

export async function getAdjustVersion(id: string | null): Promise<AdjustVersion> {
  if (!id) return getActiveAdjust();
  const r = await db().from("mlv_adjust_rules").select("*").eq("id", id).maybeSingle();
  return (r.data as AdjustVersion | null) ?? getActiveAdjust();
}

export async function listFabrics(opts: { activeOnly?: boolean } = {}): Promise<Fabric[]> {
  let q = db().from("mlv_fabrics").select("*").order("name");
  if (opts.activeOnly) q = q.eq("is_active", true);
  const r = await q;
  if (r.error) {
    console.error("[fabrics] 조회 실패:", r.error.message);
    return [];
  }
  return (r.data as Fabric[]).map((f) => ({ ...f, stretch_x: f.stretch_x == null ? null : Number(f.stretch_x), stretch_y: f.stretch_y == null ? null : Number(f.stretch_y) }));
}

export async function getFabric(id: string | null | undefined): Promise<Fabric | null> {
  if (!id) return null;
  const r = await db().from("mlv_fabrics").select("*").eq("id", id).maybeSingle();
  const f = r.data as Fabric | null;
  return f ? { ...f, stretch_x: f.stretch_x == null ? null : Number(f.stretch_x), stretch_y: f.stretch_y == null ? null : Number(f.stretch_y) } : null;
}

/** 주문 → 보정 규칙 매칭 조건 (성별·견종·체형·모질·원단) */
export function adjustContextOf(o: { pet: Pet & { breed: Breed | null } }, fabric: Fabric | null): AdjustContext {
  return {
    sex: o.pet.sex,
    breed: o.pet.breed?.name_ko ?? o.pet.breed_text,
    bodyType: o.pet.breed?.body_type ?? null,
    coat: o.pet.coat,
    fabric: fabric ? { name: fabric.name, stretchType: fabric.stretch_type, stretchX: fabric.stretch_x } : null,
  };
}

// ───────────────── 견종 ─────────────────

export async function listBreeds(): Promise<Breed[]> {
  return must(await db().from("mlv_breeds").select("*").order("name_ko"), "견종 조회") as Breed[];
}

export async function breedSamples(breedId: string | null): Promise<Sample[]> {
  if (!breedId) return [];
  const rows = must(
    await db().from("mlv_breed_measurements").select("weight_kg, sex, neck_cm, chest_cm, back_cm").eq("breed_id", breedId),
    "견종 데이터 조회",
  ) as { weight_kg: number; sex: "m" | "f" | null; neck_cm: number; chest_cm: number; back_cm: number }[];
  return rows.map((r) => ({ weightKg: Number(r.weight_kg), sex: r.sex, neck: Number(r.neck_cm), chest: Number(r.chest_cm), back: Number(r.back_cm) }));
}

// ───────────────── 이벤트 ─────────────────

export async function logEvent(orderId: string, kind: string, message: string, actor: string | null) {
  await db().from("mlv_order_events").insert({ order_id: orderId, kind, message, actor });
}

export async function setStatus(orderId: string, status: OrderStatus, actor: string | null) {
  must(await db().from("mlv_orders").update({ status, updated_at: new Date().toISOString() }).eq("id", orderId), "상태 변경");
  await logEvent(orderId, "status", `상태 → ${STATUS_LABEL[status]}`, actor);
}

// ───────────────── 주문 ─────────────────

function kstDate() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.toISOString().slice(2, 10).replace(/-/g, "");
}

async function nextOrderNo(): Promise<string> {
  const prefix = `ML-${kstDate()}-`;
  const rows = must(await db().from("mlv_orders").select("order_no").like("order_no", `${prefix}%`).order("order_no", { ascending: false }).limit(1), "주문번호") as { order_no: string }[];
  const n = rows.length ? Number(rows[0].order_no.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(3, "0")}`;
}

export const newToken = () => randomBytes(18).toString("base64url");
export const TOKEN_DAYS = 14;

export type PetInput = {
  petId?: string | null;
  name: string;
  ownerName?: string | null;
  ownerContact?: string | null;
  breedId?: string | null;
  breedText?: string | null;
  sex?: "m" | "f" | null;
  coat?: Coat | null;
  forelegType?: "narrow" | "wide" | null;
  memo?: string | null;
};

export type MeasureValues = { weightKg: number; neck: number; chest: number; back: number };

export async function upsertPet(p: PetInput): Promise<Pet> {
  const row = {
    name: p.name,
    owner_name: p.ownerName ?? null,
    owner_contact: p.ownerContact ?? null,
    breed_id: p.breedId || null,
    breed_text: p.breedText || null,
    sex: p.sex ?? null,
    coat: p.coat ?? null,
    foreleg_type: p.forelegType ?? null,
    memo: p.memo ?? null,
  };
  if (p.petId) return must(await db().from("mlv_pets").update(row).eq("id", p.petId).select("*").single(), "반려견 저장") as Pet;
  return must(await db().from("mlv_pets").insert(row).select("*").single(), "반려견 저장") as Pet;
}

export async function createOrder(input: {
  pet: PetInput;
  design: Design;
  fabricId?: string | null;
  voc?: string | null;
  measurement?: MeasureValues | null; // 없으면 보호자 링크 대기
  actor: string;
}): Promise<Order> {
  const pet = await upsertPet(input.pet);
  const [rules, adjust] = await Promise.all([getActiveRules(), getActiveAdjust()]);
  const withLink = !input.measurement;
  let order: Order | null = null;
  for (let i = 0; i < 3 && !order; i++) {
    const r = await db()
      .from("mlv_orders")
      .insert({
        order_no: await nextOrderNo(),
        pet_id: pet.id,
        design: input.design,
        status: withLink ? "input" : "validate",
        rule_version_id: rules.id,
        ...(adjust.id ? { adjust_version_id: adjust.id } : {}),
        ...(input.fabricId ? { fabric_id: input.fabricId } : {}),
        voc: input.voc || null,
        measure_token: newToken(),
        measure_token_expires_at: new Date(Date.now() + TOKEN_DAYS * 86400e3).toISOString(),
        created_by: input.actor,
      })
      .select("*")
      .single();
    if (r.error?.code === "23505") continue; // 주문번호 동시 생성 충돌 → 재시도
    order = must(r, "주문 생성") as Order;
  }
  if (!order) throw new Error("주문번호 생성에 실패했습니다. 다시 시도해 주세요.");
  await logEvent(order.id, "status", withLink ? "주문 생성 — 보호자 측정 링크 대기" : "주문 생성 (상담 입력)", input.actor);
  if (input.measurement) {
    await addMeasurement(order.id, input.measurement, "consult", input.actor);
  }
  return order;
}

/** 실측값 추가 (재측정·수정 이력 보존) → 즉시 검증 */
export async function addMeasurement(
  orderId: string,
  v: MeasureValues,
  source: MeasurementSource,
  actor: string | null,
  opts: { editedFromId?: string | null; extra?: Record<string, unknown> } = {},
): Promise<{ measurement: Measurement; validation: Validation }> {
  const m = must(
    await db()
      .from("mlv_measurements")
      .insert({
        order_id: orderId,
        weight_kg: v.weightKg,
        neck_cm: v.neck,
        chest_cm: v.chest,
        back_cm: v.back,
        source,
        created_by: actor,
        edited_from_id: opts.editedFromId ?? null,
        extra: opts.extra ?? {},
      })
      .select("*")
      .single(),
    "실측값 저장",
  ) as Measurement;
  await logEvent(orderId, "measurement", `실측값 ${v.neck}/${v.chest}/${v.back}cm · ${v.weightKg}kg (${source === "owner_edit" ? "수정" : source === "consult" ? "상담" : "보호자"})`, actor);
  const order = must(await db().from("mlv_orders").select("status").eq("id", orderId).single(), "주문 조회") as { status: OrderStatus };
  if (order.status === "input" || order.status === "pattern") await setStatus(orderId, "validate", actor);
  const validation = await runValidation(m.id);
  return { measurement: m, validation };
}

export async function runValidation(measurementId: string, opts: { withLlm?: boolean } = {}): Promise<Validation> {
  const m = must(await db().from("mlv_measurements").select("*").eq("id", measurementId).single(), "실측값 조회") as Measurement;
  const o = must(await db().from("mlv_orders").select("*, pet:mlv_pets(*, breed:mlv_breeds(*))").eq("id", m.order_id).single(), "주문 조회") as Order & {
    pet: Pet & { breed: Breed | null };
  };
  const [samples, cfg, adjust] = await Promise.all([breedSamples(o.pet.breed_id), getValidationConfig(), getAdjustVersion(o.adjust_version_id ?? null)]);
  const result = validate(
    {
      weightKg: Number(m.weight_kg),
      neck: Number(m.neck_cm),
      chest: Number(m.chest_cm),
      back: Number(m.back_cm),
      coat: o.pet.coat,
      sex: o.pet.sex,
      furAllowance: coatAllowance(adjust.rules, o.pet.coat),
    },
    samples,
    cfg,
  );
  let llm: { staff: string | null; customer: string | null } = { staff: null, customer: null };
  if (opts.withLlm !== false) {
    llm = await explainValidation(result, {
      petName: o.pet.name,
      breed: o.pet.breed?.name_ko ?? o.pet.breed_text ?? "견종 미상",
      coat: o.pet.coat,
    });
  }
  return must(
    await db()
      .from("mlv_validations")
      .insert({ measurement_id: m.id, grade: result.grade, details: result, suggested: result.suggested, llm_message: llm.staff, customer_message: llm.customer })
      .select("*")
      .single(),
    "검증 결과 저장",
  ) as Validation;
}

/** 검증 통과 처리 → 패턴 생성 단계로 */
export async function proceedToPattern(orderId: string, validationId: string, decision: "proceed" | "ignore" | "accept" | "edit", actor: string) {
  const v = must(await db().from("mlv_validations").select("measurement_id").eq("id", validationId).single(), "검증 조회") as { measurement_id: string };
  must(await db().from("mlv_validations").update({ decision, decided_by: actor, decided_at: new Date().toISOString() }).eq("id", validationId), "판단 저장");
  must(await db().from("mlv_measurements").update({ is_final: false }).eq("order_id", orderId), "최종값 지정");
  must(await db().from("mlv_measurements").update({ is_final: true }).eq("id", v.measurement_id), "최종값 지정");
  await setStatus(orderId, "pattern", actor);
}

export type OrderFull = Order & {
  pet: Pet & { breed: Breed | null };
  fabric: Fabric | null;
  measurements: (Measurement & { validations: Validation[] })[];
  events: OrderEvent[];
  fittings: Fitting[];
  patterns: PatternRow[];
};

export async function getOrderFull(id: string): Promise<OrderFull | null> {
  const r = await db()
    .from("mlv_orders")
    .select(
      "*, pet:mlv_pets(*, breed:mlv_breeds(*)), fabric:mlv_fabrics(*), measurements:mlv_measurements(*, validations:mlv_validations(*)), events:mlv_order_events(*), fittings:mlv_fittings(*), patterns:mlv_patterns(id, order_id, measurement_id, rule_version_id, computed, params, seams, printed_at, created_at)",
    )
    .eq("id", id)
    .maybeSingle();
  const o = must(r, "주문 조회") as OrderFull | null;
  if (!o) return null;
  if (o.fabric) o.fabric = { ...o.fabric, stretch_x: o.fabric.stretch_x == null ? null : Number(o.fabric.stretch_x), stretch_y: o.fabric.stretch_y == null ? null : Number(o.fabric.stretch_y) };
  const byTime = <T extends { created_at: string }>(a: T, b: T) => a.created_at.localeCompare(b.created_at);
  o.measurements.sort(byTime);
  o.measurements.forEach((m) => m.validations.sort(byTime));
  o.events.sort(byTime);
  o.fittings.sort(byTime);
  o.patterns.sort(byTime);
  return o;
}

/** 패턴에 쓸 최종 실측값: is_final 우선, 없으면 최신 */
export function finalMeasurement(o: OrderFull): (Measurement & { validations: Validation[] }) | null {
  return o.measurements.find((m) => m.is_final) ?? o.measurements[o.measurements.length - 1] ?? null;
}

export type OrderListRow = Order & { pet: Pick<Pet, "name" | "owner_name" | "breed_text"> & { breed: Pick<Breed, "name_ko"> | null } };

export async function listOrders(status?: OrderStatus | "active" | null): Promise<OrderListRow[]> {
  let q = db().from("mlv_orders").select("*, pet:mlv_pets(name, owner_name, breed_text, breed:mlv_breeds(name_ko))").order("created_at", { ascending: false }).limit(300);
  if (status === "active") q = q.not("status", "in", "(fitted,canceled)");
  else if (status) q = q.eq("status", status);
  return must(await q, "주문 목록") as OrderListRow[];
}

export async function getOrderByToken(token: string) {
  const r = await db().from("mlv_orders").select("*, pet:mlv_pets(*, breed:mlv_breeds(*))").eq("measure_token", token).maybeSingle();
  const o = must(r, "측정 링크 조회") as (Order & { pet: Pet & { breed: Breed | null } }) | null;
  if (!o) return null;
  if (o.measure_token_expires_at && new Date(o.measure_token_expires_at) < new Date()) return { expired: true as const, order: o };
  return { expired: false as const, order: o };
}

/** PDF 출력 기록: 상태 → 출력 완료, 패턴 스냅샷 저장 */
export async function recordPrinted(
  orderId: string,
  snap: {
    measurementId: string | null;
    ruleVersionId: string | null;
    adjustVersionId: string | null;
    computed: Record<string, number>;
    computedBefore: Record<string, number>;
    adjust: unknown[];
    params: Record<string, string>;
    seams: Record<string, number>;
    svg: string;
  },
  actor: string,
  format: string,
) {
  must(
    await db().from("mlv_patterns").insert({
      order_id: orderId,
      measurement_id: snap.measurementId,
      rule_version_id: snap.ruleVersionId,
      computed: snap.computed,
      computed_before: snap.computedBefore,
      adjust: snap.adjust,
      adjust_version_id: snap.adjustVersionId,
      params: snap.params,
      seams: snap.seams,
      svg: snap.svg,
      printed_at: new Date().toISOString(),
    }),
    "패턴 저장",
  );
  const o = must(await db().from("mlv_orders").select("status").eq("id", orderId).single(), "주문 조회") as { status: OrderStatus };
  if (o.status === "pattern" || o.status === "validate") await setStatus(orderId, "printed", actor);
  await logEvent(orderId, "pdf", `재단용 PDF 출력 (${format})`, actor);
}

/** 피팅 결과 저장. 통과·부분수정이면 최종 실측값을 견종 DB에 자동 누적 (F7) */
export async function saveFitting(orderId: string, f: Omit<Fitting, "id" | "order_id" | "created_at" | "created_by" | "photos">, actor: string) {
  must(await db().from("mlv_fittings").insert({ ...f, order_id: orderId, created_by: actor }), "피팅 결과 저장");
  await logEvent(orderId, "fitting", `피팅 결과: ${f.result ?? "-"}${f.returned ? ` / 반품(${f.return_reason === "size" ? "사이즈" : "기타"})` : ""}`, actor);
  const o = await getOrderFull(orderId);
  if (!o) return;
  if (o.status !== "fitted") await setStatus(orderId, "fitted", actor);
  const m = finalMeasurement(o);
  const already = must(await db().from("mlv_breed_measurements").select("id").eq("order_id", orderId).limit(1), "견종 DB 조회") as { id: string }[];
  if (m && o.pet.breed_id && (f.result === "pass" || f.result === "minor_fix") && !f.returned && !already.length) {
    must(
      await db().from("mlv_breed_measurements").insert({
        breed_id: o.pet.breed_id,
        weight_kg: m.weight_kg,
        sex: o.pet.sex,
        coat: o.pet.coat,
        neck_cm: m.neck_cm,
        chest_cm: m.chest_cm,
        back_cm: m.back_cm,
        source: "fitting",
        order_id: orderId,
      }),
      "견종 DB 누적",
    );
    await logEvent(orderId, "note", "피팅 완료 치수를 견종 DB에 추가했습니다", actor);
  }
}
