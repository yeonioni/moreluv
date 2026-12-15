import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { matchHeader, parseGrid, parseNum, parseWorkbook, TEMPLATE_HEADERS } from "../excel";

describe("breed excel upload", () => {
  it("matches lenient headers and units", () => {
    expect(matchHeader("등 길이 (cm)")).toEqual({ field: "back", scale: 1 });
    expect(matchHeader("목둘레(mm)")).toEqual({ field: "neck", scale: 0.1 });
    expect(matchHeader("몸무게(g)")).toEqual({ field: "weight", scale: 0.001 });
    expect(matchHeader("Chest")?.field).toBe("chest");
    expect(matchHeader("견종명")?.field).toBe("breed");
    expect(matchHeader("비고")).toBeNull();
    expect(parseNum("30cm")).toBe(30);
    expect(parseNum("300mm")).toBe(30);
    expect(parseNum("4,500g")).toBe(4.5);
  });

  it("finds header row, converts units, reports bad rows", () => {
    const p = parseGrid([
      ["자사몰 상담 데이터"],
      ["품종", "몸무게", "성별", "털", "목둘레(mm)", "가슴", "등길이", "비고"],
      ["말티즈", 3200, "중성화 암컷", "장모", 225, 36, 27, "x"],
      ["푸들", "5.8kg", "수", "", 270, 41, 33],
      ["", 3, "", "", 200, 30, 20],
      [],
      ["불독", 7, "", "단모", 370, "?", 30],
    ]);
    expect(p.rows).toHaveLength(2);
    expect(p.rows[0]).toMatchObject({ line: 3, breed: "말티즈", weightKg: 3.2, sex: "f", coat: "long", neck: 22.5, chest: 36, back: 27, source: "consult" });
    expect(p.rows[1]).toMatchObject({ weightKg: 5.8, sex: "m", coat: null });
    expect(p.errors.map((e) => e.line)).toEqual([5, 7]);
  });

  it("errors when required column missing", () => {
    const p = parseGrid([["견종", "목둘레", "가슴둘레"]]);
    expect(p.rows).toEqual([]);
    expect(p.errors[0].message).toContain("체중");
  });

  it("reads an xlsx workbook", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("data");
    ws.addRow(TEMPLATE_HEADERS);
    ws.addRow(["포메라니안", 3, "암", "이중모", 24, { formula: "20+22", result: 42 }, 21, "외부"]);
    const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const p = await parseWorkbook(buf);
    expect(p.errors).toEqual([]);
    expect(p.rows[0]).toMatchObject({ breed: "포메라니안", chest: 42, coat: "double", source: "external" });
  });
});
