import { describe, expect, it } from "vitest";
import { computeOrderRows, toCSV, type MetricsInput } from "../orders-export";

const t = (min: number, day = 1) => new Date(Date.UTC(2026, 11, day, 0, min)).toISOString();

const input: MetricsInput = {
  orders: [
    { id: "o1", order_no: "ML-1", status: "fitted", created_at: t(0), pet_name: "콩이", breed_name: "푸들" },
    { id: "o2", order_no: "ML-2", status: "printed", created_at: t(0, 8), pet_name: "보리, \"주니어\"", breed_name: "불독" },
    { id: "o3", order_no: "ML-3", status: "validate", created_at: t(0, 9), pet_name: "두부", breed_name: null },
    { id: "o4", order_no: "ML-4", status: "canceled", created_at: t(0, 9), pet_name: "x", breed_name: null },
  ],
  measurements: [
    { id: "m1", order_id: "o1", source: "consult", created_at: t(1) },
    { id: "m2a", order_id: "o2", source: "customer_link", created_at: t(1, 8) },
    { id: "m2b", order_id: "o2", source: "remeasure", created_at: t(15, 8) },
    { id: "m3", order_id: "o3", source: "customer_link", created_at: t(1, 9) },
  ],
  validations: [
    { measurement_id: "m1", grade: "ok", created_at: t(2) },
    { measurement_id: "m2a", grade: "remeasure", created_at: t(2, 8) },
    { measurement_id: "m2b", grade: "ok", created_at: t(16, 8) },
    { measurement_id: "m3", grade: "warn", created_at: t(2, 9) },
  ],
  fittings: [
    { order_id: "o1", result: "pass", returned: false, return_reason: null, created_at: t(100) },
    { order_id: "o2", result: "minor_fix", returned: true, return_reason: "size", created_at: t(100, 8) },
  ],
};

describe("주문 내역 CSV", () => {
  it("order rows: first grade, blocked", () => {
    const rows = computeOrderRows(input);
    const [r1, r2, r3] = rows;
    expect(r1.blocked).toBe(false);
    expect(r2.firstGrade).toBe("remeasure");
    expect(r2.blocked).toBe(true);
    expect(r3.firstGrade).toBe("warn");
  });

  it("empty input", () => {
    expect(computeOrderRows({ orders: [], measurements: [], validations: [], fittings: [] })).toEqual([]);
  });

  it("csv has BOM, header and escaped cells", () => {
    const csv = toCSV(computeOrderRows(input));
    expect(csv.startsWith("﻿주문번호,")).toBe(true);
    expect(csv).toContain('"보리, ""주니어"""');
    const line1 = csv.split("\r\n")[1].split(",");
    expect(line1[0]).toBe("ML-1");
    expect(csv.split("\r\n")[2]).toContain("재측정 필요,Y,부분 수정,Y,사이즈");
  });
});
