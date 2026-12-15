import { describe, expect, it } from "vitest";
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { PDFDocument } from "pdf-lib";
import { patternSVG } from "@/lib/pattern";
import { renderPdf } from "..";

const fontBytes = new Uint8Array(readFileSync(join(__dirname, "../fonts/Pretendard-Regular.ttf")));
const sheet = patternSVG([
  { body: { N: 30, C: 42, B: 37 }, design: "tshirt", meta: { orderNo: "T-0002", petName: "보리", breed: "푸들" } },
]);

describe("재단용 PDF", () => {
  it("A4 분할: 안내 1p + 행×열 페이지, A4 크기", async () => {
    const bytes = await renderPdf(sheet, { format: "a4", fontBytes, title: "T-0002 보리" });
    const doc = await PDFDocument.load(bytes);
    const W = sheet.width * 10, H = sheet.height * 10;
    const n = (cw: number, ch: number) => Math.ceil((W - 10) / (cw - 10)) * Math.ceil((H - 10) / (ch - 10));
    expect(doc.getPageCount()).toBe(1 + Math.min(n(190, 271), n(277, 184)));
    const { width, height } = doc.getPage(1).getSize();
    const sorted = [width, height].sort((a, b) => a - b);
    expect(sorted[0]).toBeCloseTo((210 * 72) / 25.4, 1);
    expect(sorted[1]).toBeCloseTo((297 * 72) / 25.4, 1);
    if (process.env.DUMP_DIR) writeFileSync(join(process.env.DUMP_DIR, "a4.pdf"), bytes);
  });
  it("A1 1장", async () => {
    const bytes = await renderPdf(sheet, { format: "a1", fontBytes });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    if (process.env.DUMP_DIR) writeFileSync(join(process.env.DUMP_DIR, "a1.pdf"), bytes);
  });
  it("플로터 롤: 폭 914mm", async () => {
    const bytes = await renderPdf(sheet, { format: "roll", fontBytes });
    const p = (await PDFDocument.load(bytes)).getPage(0).getSize();
    expect(p.width).toBeCloseTo((914 * 72) / 25.4, 1);
  });
  it("너무 큰 도면은 A1 거부", async () => {
    const big = patternSVG(Array.from({ length: 6 }, () => ({ body: { N: 42, C: 70, B: 52 }, design: "tshirt" as const, meta: {} })));
    await expect(renderPdf(big, { format: "a1", fontBytes })).rejects.toThrow(/A1보다 큽니다/);
  });
});
