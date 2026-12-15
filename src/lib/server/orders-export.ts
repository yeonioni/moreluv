// 주문 내역 CSV 내보내기 (보고서·경연 자료용). 계산부는 순수 함수 → 단위 테스트, DB 조회는 loadMetricsInput 하나로 분리.
import type { Grade } from "../validation";
import { selectAll } from "./supabase";
import type { Fitting, MeasurementSource, OrderStatus } from "../types";

// ───────────────── 입력 행 (DB 에서 필요한 컬럼만) ─────────────────
export type MOrder = {
  id: string;
  order_no: string;
  status: OrderStatus;
  created_at: string;
  pet_name: string | null;
  breed_name: string | null;
};
export type MMeasurement = { id: string; order_id: string; source: MeasurementSource; created_at: string };
export type MValidation = { measurement_id: string; grade: Grade; created_at: string };
export type MFitting = Pick<Fitting, "order_id" | "result" | "returned" | "return_reason" | "created_at">;

export type MetricsInput = {
  orders: MOrder[];
  measurements: MMeasurement[];
  validations: MValidation[];
  fittings: MFitting[];
};

export type OrderMetricRow = {
  orderId: string;
  orderNo: string;
  createdAt: string;
  petName: string;
  breedName: string;
  status: OrderStatus;
  firstGrade: Grade | null;
  blocked: boolean; // 보호자 측정 오류 사전 차단
  fitResult: Fitting["result"];
  returned: boolean;
  returnReason: Fitting["return_reason"];
};

const ms = (s: string) => new Date(s).getTime();

function groupBy<T, K>(xs: T[], key: (x: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const x of xs) {
    const k = key(x);
    const a = m.get(k);
    if (a) a.push(x);
    else m.set(k, [x]);
  }
  return m;
}

/** 주문별 한 줄 (CSV) */
export function computeOrderRows(input: MetricsInput): OrderMetricRow[] {
  const measBy = groupBy(input.measurements, (m) => m.order_id);
  const valBy = groupBy(input.validations, (v) => v.measurement_id);
  const fitBy = groupBy(input.fittings, (f) => f.order_id);
  const byTime = <T extends { created_at: string }>(a: T, b: T) => a.created_at.localeCompare(b.created_at);

  return input.orders.map((o) => {
    const meas = [...(measBy.get(o.id) ?? [])].sort(byTime);
    const first = meas[0];
    const firstVals = first ? [...(valBy.get(first.id) ?? [])].sort(byTime) : [];
    const firstGrade = firstVals[0]?.grade ?? null;
    const corrected = meas.some((m) => m.source === "owner_edit" || m.source === "remeasure");
    const blocked = firstGrade === "remeasure" || corrected;

    const fits = [...(fitBy.get(o.id) ?? [])].sort(byTime);
    const fit = fits[fits.length - 1];
    return {
      orderId: o.id,
      orderNo: o.order_no,
      createdAt: o.created_at,
      petName: o.pet_name ?? "",
      breedName: o.breed_name ?? "",
      status: o.status,
      firstGrade,
      blocked,
      fitResult: fit?.result ?? null,
      returned: fits.some((f) => f.returned),
      returnReason: fits.find((f) => f.returned)?.return_reason ?? null,
    };
  });
}

// ───────────────── CSV ─────────────────
const GRADE_KO: Record<Grade, string> = { ok: "정상", warn: "주의", remeasure: "재측정 필요" };
const FIT_KO = { pass: "수정 없이 통과", minor_fix: "부분 수정", remake: "재제작" } as const;
const STATUS_KO: Record<OrderStatus, string> = {
  input: "실측 입력 대기",
  validate: "검증",
  pattern: "패턴 생성",
  printed: "출력 완료",
  made: "제작 완료",
  fitted: "피팅 완료",
  canceled: "취소",
};

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const fmtDate = (iso: string) => new Date(ms(iso) + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ");

/** 엑셀에서 바로 열리도록 BOM + CRLF */
export function toCSV(rows: OrderMetricRow[]): string {
  const head = [
    "주문번호",
    "생성일(KST)",
    "반려견",
    "견종",
    "상태",
    "최초검증판정",
    "보호자측정오류차단",
    "피팅결과",
    "반품여부",
    "반품사유",
  ];
  const lines = rows.map((r) =>
    [
      r.orderNo,
      fmtDate(r.createdAt),
      r.petName,
      r.breedName,
      STATUS_KO[r.status],
      r.firstGrade ? GRADE_KO[r.firstGrade] : "",
      r.blocked ? "Y" : "N",
      r.fitResult ? FIT_KO[r.fitResult] : "",
      r.returned ? "Y" : "N",
      r.returned ? (r.returnReason === "size" ? "사이즈" : r.returnReason === "other" ? "기타" : "") : "",
    ]
      .map(csvCell)
      .join(","),
  );
  return "﻿" + [head.join(","), ...lines].join("\r\n") + "\r\n";
}

// ───────────────── DB 조회 (서버 전용) ─────────────────

export async function loadMetricsInput(): Promise<MetricsInput> {
  type ORow = { id: string; order_no: string; status: OrderStatus; created_at: string; pet: { name: string; breed_text: string | null; breed: { name_ko: string } | null } | null };
  const [orders, measurements, validations, fittings] = await Promise.all([
    selectAll<ORow>("mlv_orders", "id, order_no, status, created_at, pet:mlv_pets(name, breed_text, breed:mlv_breeds(name_ko))", "주문 조회"),
    selectAll<MMeasurement>("mlv_measurements", "id, order_id, source, created_at", "실측값 조회"),
    selectAll<MValidation>("mlv_validations", "id, measurement_id, grade, created_at", "검증 조회"),
    selectAll<MFitting>("mlv_fittings", "id, order_id, result, returned, return_reason, created_at", "피팅 조회"),
  ]);
  return {
    orders: orders.map((o) => ({
      id: o.id,
      order_no: o.order_no,
      status: o.status,
      created_at: o.created_at,
      pet_name: o.pet?.name ?? null,
      breed_name: o.pet?.breed?.name_ko ?? o.pet?.breed_text ?? null,
    })),
    measurements,
    validations,
    fittings,
  };
}
