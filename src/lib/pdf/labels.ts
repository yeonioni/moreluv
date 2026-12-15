export type PdfFormat = "a4" | "a1" | "a0" | "roll";
export const PDF_FORMAT_LABEL: Record<PdfFormat, string> = {
  a4: "A4 분할 인쇄",
  a1: "A1 전지 1장",
  a0: "A0 전지 1장",
  roll: "플로터 롤",
};
