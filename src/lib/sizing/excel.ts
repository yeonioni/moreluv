// 2-1 룰 수식 ↔ 엑셀 열 표기. 대표님 시트(size_table.xlsx 시트 1)와 같은 열 이름으로 보여 주고 내보내기 위해.
import type { RuleSet } from "./rules";

/** 입력 3값의 엑셀 열: B=목둘레, C=가슴둘레, D=등길이 */
export const INPUT_COL: Record<"N" | "C" | "B", string> = { N: "B", C: "C", B: "D" };

/** 대표님 시트 2행 머리글 (열 순서 그대로) — 내보내기에서 사용 */
export const SHEET_HEADERS: [string, string][] = [
  ["B", "목둘레"],
  ["C", "가슴둘레"],
  ["D", "등길이"],
  ["E", "티셔츠 등길이"],
  ["F", "올인원등길이"],
  ["G", "기본소매길이"],
  ["H", "반소매길이"],
  ["I", "꼬리~사타구니점"],
  ["J", "바깥쪽뒷다리 진동"],
  ["K", "야매허리둘레"],
  ["L", "허리둘레"],
  ["M", "1.올인원(가로박스)"],
  ["N", "9.목~허리위치"],
  ["O", "2.허리~꼬리(세로박스)=등밑길이"],
  ["P", "3.꼬리가로진동=작은 박스가로"],
  ["Q", "엉덩이길이"],
  ["R", "4.작은세로박스"],
  ["S", "5.허벅지통"],
  ["T", "8.꼬리~사타구니점=엉덩이 진동"],
  ["U", "7.바깥쪽뒷다리 진동=허벅지 진동"],
  ["V", "6.바지길이"],
  ["W", "7.허벅지 시접"],
  ["X", "8.엉덩이쪽다리"],
  ["Y", "올인원 배길이"],
  ["Z", "티셔츠 배길이"],
  ["AA", "9.다리 절개."],
  ["AB", "몸무게"],
  ["AC", "세미크롭"],
  ["AD", "크롭"],
  ["AE", "목표 어깨선"],
  ["AF", "오른쪽으로 이동"],
  ["AG", "아래로 이동"],
  ["AH", "등판목너비"],
  ["AI", "배목너비"],
  ["AJ", "등목점"],
  ["AK", "배목점"],
  ["AL", "앞가슴폭"],
  ["AM", "앞가슴 상단"],
  ["AN", "기본몸판"],
  ["AO", "배판목올림"],
  ["AP", "진동깊이"],
  ["AQ", "앞다리가 좁은 체형은 등폰폭"],
  ["AR", "앞다리가 넓은 체형의 등판폭"],
  ["AS", "배판밑단 끝점"],
  ["AT", "등판 끝점"],
  ["AU", "배판/등판"],
];

/** 시트에서 같은 공식을 두 번 쓰는 열 (T=I, U=J) */
export const DUP_COLS: Record<string, string> = { T: "tail_crotch", U: "hindleg_armhole" };

/** 룰 키 → 엑셀 열 */
export function colMap(ruleset: RuleSet): Record<string, string> {
  const m: Record<string, string> = { ...INPUT_COL };
  for (const r of ruleset.rules) if (r.col) m[r.key] = r.col;
  return m;
}

/**
 * 룰 수식을 엑셀 열 표기로. row 를 주면 셀 참조(예: D4), 없으면 열 이름만(예: D).
 * lookup 표나 열이 없는 키를 쓰면 null (값으로만 내보냄).
 */
export function toExcelFormula(expr: string, ruleset: RuleSet, row?: number): string | null {
  const m = colMap(ruleset);
  let ok = true;
  const out = expr.replace(/[A-Za-z_][A-Za-z0-9_]*/g, (id) => {
    if (id === "lookup" || id in ruleset.tables) {
      ok = false;
      return id;
    }
    const col = m[id];
    if (!col) {
      ok = false;
      return id;
    }
    return row != null ? `${col}${row}` : col;
  });
  return ok ? out.replace(/\s+/g, "") : null;
}

/** 화면 표시용: 열 이름 수식 (×·÷ 기호) — lookup 은 사이즈표 보간 설명 */
export function displayFormula(expr: string, ruleset: RuleSet): string {
  const f = toExcelFormula(expr, ruleset);
  if (!f) return /lookup\(/.test(expr) ? "사이즈표 값을 가슴둘레(C)로 보간" : expr;
  return f.replace(/\*/g, "×").replace(/\//g, "÷");
}

/** 엑셀 열 이름 → 순서 (A=1, AA=27) */
export function colIndex(col: string): number {
  return [...col.toUpperCase()].reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
}
