// 2-1 주문별 치수 계산 결과 → 대표님 시트(size_table.xlsx 시트 1) 형식 .xlsx
// 1행 "사이즈표"(병합) · 2행 머리글 · 3행 공식 · 4행~ 데이터. 열 순서·머리글은 원본과 같다.
import ExcelJS from "exceljs";
import { computeSizes, nearestSize, type BodyInput, type RuleSet } from "../sizing";
import { colMap, DUP_COLS, SHEET_HEADERS, toExcelFormula } from "../sizing/excel";
import type { AdjustResult } from "../adjust";

export type SizingXlsxInput = {
  orderNo: string;
  petName: string;
  breed: string | null;
  weightKg: number | null;
  info: [string, string][]; // 주문 정보 시트에 넣을 항목
  ruleset: RuleSet;
  adjust: AdjustResult;
};

const PINK = "FFF6E9EE";
const GRAY = "FFF4F2F1";

/** 3행 '공식' 문구: 키를 원본 시트처럼 머리글 이름으로 (예: (가슴둘레+1)/2) */
function formulaText(expr: string, ruleset: RuleSet): string {
  const cols = colMap(ruleset);
  const head = Object.fromEntries(SHEET_HEADERS);
  if (/lookup\(/.test(expr)) return "사이즈표 값 (가슴둘레로 보간)";
  return expr.replace(/[A-Za-z_][A-Za-z0-9_]*/g, (id) => head[cols[id] ?? ""] ?? id).replace(/\s+/g, "");
}

export async function sizingXlsx(x: SizingXlsxInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "more luv 패턴 스튜디오";
  const ws = wb.addWorksheet("시트 1", { views: [{ state: "frozen", xSplit: 1, ySplit: 3 }] });
  const byCol = new Map(x.ruleset.rules.filter((r) => r.col).map((r) => [r.col!, r]));
  for (const [c, k] of Object.entries(DUP_COLS)) {
    const r = x.ruleset.rules.find((q) => q.key === k);
    if (r) byCol.set(c, r);
  }

  // 1·2행
  ws.mergeCells("A1:AW1");
  ws.getCell("A1").value = "사이즈표";
  ws.getCell("A1").font = { bold: true, size: 13 };
  for (const [col, label] of SHEET_HEADERS) {
    const c = ws.getCell(`${col}2`);
    c.value = label;
    c.font = { bold: true };
    c.alignment = { wrapText: true, vertical: "middle", horizontal: "center" };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GRAY } };
  }
  ws.getRow(2).height = 42;
  // 3행 공식
  ws.getCell("A3").value = "공식";
  for (const [col] of SHEET_HEADERS) {
    const r = byCol.get(col);
    if (r) ws.getCell(`${col}3`).value = formulaText(r.expr, x.ruleset);
  }
  ws.getRow(3).font = { color: { argb: "FF8E8889" }, size: 9 };

  /** 한 행 쓰기. withFormula=true 면 엑셀 수식(+계산값), 아니면 값만 */
  const writeRow = (row: number, label: string, body: BodyInput, values: Record<string, number>, withFormula: boolean) => {
    ws.getCell(`A${row}`).value = label;
    ws.getCell(`A${row}`).font = { bold: true };
    ws.getCell(`B${row}`).value = body.N;
    ws.getCell(`C${row}`).value = body.C;
    ws.getCell(`D${row}`).value = body.B;
    for (const [col] of SHEET_HEADERS) {
      const r = byCol.get(col);
      if (!r) continue;
      const v = Math.round(values[r.key] * 1e6) / 1e6;
      const f = withFormula ? toExcelFormula(r.expr, x.ruleset, row) : null;
      ws.getCell(`${col}${row}`).value = f ? { formula: f, result: v } : v;
      ws.getCell(`${col}${row}`).numFmt = "0.00";
    }
    if (x.weightKg != null) ws.getCell(`AB${row}`).value = `${x.weightKg}kg`;
  };

  // 4행: 엑셀 계산 (보정 전) — 원본과 같은 수식
  writeRow(4, `${x.orderNo} 엑셀 계산`, x.adjust.bodyBefore, x.adjust.before, true);
  // 5행: 보정 후 (패턴 입력) — 보정으로 바뀐 칸은 분홍 배경 + 메모
  writeRow(5, `${x.orderNo} 보정 후`, x.adjust.bodyAfter, x.adjust.after, false);
  const changed = new Set(x.adjust.changedKeys);
  const why = new Map<string, string[]>();
  for (const a of x.adjust.applied) for (const e of a.effects) why.set(e.target, [...(why.get(e.target) ?? []), a.chip]);
  const cols = colMap(x.ruleset);
  for (const k of changed) {
    const col = cols[k];
    if (!col) continue;
    const cell = ws.getCell(`${col}5`);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PINK } };
    cell.font = { bold: true };
    const reasons = why.get(k) ?? (k === "N" || k === "C" || k === "B" ? [] : ["실측 보정에 따른 재계산"]);
    if (reasons.length) cell.note = reasons.join("\n");
  }
  // 6행: 가장 가까운 기성 사이즈 (참고)
  const near = nearestSize(x.adjust.bodyBefore);
  writeRow(6, `가까운 기성 ${near.row.size}`, near.row, computeSizes(near.row, x.ruleset), true);
  ws.getRow(6).font = { color: { argb: "FF5E595A" } };

  ws.getColumn("A").width = 24;
  for (const [col] of SHEET_HEADERS) ws.getColumn(col).width = 11;

  // 주문 정보·적용된 보정
  const info = wb.addWorksheet("주문 정보");
  info.columns = [
    { header: "항목", key: "k", width: 22 },
    { header: "내용", key: "v", width: 70 },
  ];
  info.getRow(1).font = { bold: true };
  info.addRow({ k: "주문번호", v: x.orderNo });
  info.addRow({ k: "반려견", v: [x.petName, x.breed].filter(Boolean).join(" · ") });
  for (const [k, v] of x.info) info.addRow({ k, v });
  info.addRow({});
  info.addRow({ k: "적용된 보정", v: x.adjust.applied.length ? "" : "없음 (엑셀 계산값 그대로)" }).font = { bold: true };
  for (const a of x.adjust.applied) info.addRow({ k: a.chip + (a.needsReview ? " (확인 필요)" : ""), v: a.reason });

  return Buffer.from(await wb.xlsx.writeBuffer());
}
