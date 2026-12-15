import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { DEFAULT_RULESET } from "@/lib/sizing";
import { displayFormula, SHEET_HEADERS, toExcelFormula } from "@/lib/sizing/excel";
import { applyAdjust, DEFAULT_ADJUST_RULES } from "@/lib/adjust";
import sheet from "@/lib/sizing/__tests__/excel-sheet1.json";
import { sizingXlsx } from "../sizing-xlsx";

describe("엑셀 열 표기", () => {
  it("룰 수식 → 엑셀 셀 수식 (원본 시트와 같은 참조)", () => {
    const f = (k: string) => toExcelFormula(DEFAULT_RULESET.rules.find((r) => r.key === k)!.expr, DEFAULT_RULESET, 4);
    expect(f("tshirt_back")).toBe("D4*0.8");
    expect(f("body_base")).toBe("(C4+1)/2");
    expect(f("back_w_narrow")).toBe("AN4*0.7");
    expect(f("back_neck_w")).toBe("B4/4+1");
    expect(f("shoulder_target")).toBeNull(); // lookup 은 값으로
  });
  it("화면 표시용", () => {
    expect(displayFormula("(C + 1) / 2", DEFAULT_RULESET)).toBe("(C+1)÷2");
    expect(displayFormula("body_base / 3", DEFAULT_RULESET)).toBe("AN÷3");
  });
});

describe("주문별 xlsx 내보내기", () => {
  it("원본 시트 머리글·열 순서, 보정 전 행은 엑셀 값과 일치, 보정 후 행은 보정값", async () => {
    const s = (sheet as Record<string, number | string>[])[0];
    const body = { N: s.B as number, C: s.C as number, B: s.D as number };
    const adjust = applyAdjust(body, { sex: "m" }, DEFAULT_ADJUST_RULES);
    const buf = await sizingXlsx({ orderNo: "ML-TEST", petName: "콩이", breed: "푸들", weightKg: 2.5, info: [["성별", "수컷"]], ruleset: DEFAULT_RULESET, adjust });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("시트 1")!;
    expect(ws.getCell("A1").value).toBe("사이즈표");
    for (const [col, label] of SHEET_HEADERS) expect(ws.getCell(`${col}2`).value).toBe(label);
    const val = (addr: string) => {
      const v = ws.getCell(addr).value as number | { result: number };
      return typeof v === "number" ? v : v.result;
    };
    // 4행 = 엑셀 시트 S 행과 소수 둘째 자리 일치
    for (const [col, v] of Object.entries(s)) {
      if (["size", "AA", "AB"].includes(col) || typeof v !== "number") continue;
      expect(val(`${col}4`), col).toBeCloseTo(v, 2);
    }
    expect((ws.getCell("AN4").value as { formula: string }).formula).toBe("(C4+1)/2");
    // 5행 = 보정 후 (수컷 배판 밑단 −2)
    expect(val("AS5")).toBeCloseTo((s.AS as number) - 2, 2);
    expect(ws.getCell("AS5").note).toBeTruthy();
    expect(wb.getWorksheet("주문 정보")).toBeTruthy();
  });
});
