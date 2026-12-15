// 견종 실측 엑셀 일괄 업로드 파서. 머리글 이름·단위는 느슨하게 맞춘다.
// 클라이언트는 이 파일의 타입만 import 한다 (exceljs 는 서버에서만 로드).
import type { Coat } from "@/lib/validation";

export type UploadSource = "consult" | "fitting" | "external";
export type UploadRow = {
  line: number; // 엑셀 행 번호
  breed: string;
  weightKg: number;
  sex: "m" | "f" | null;
  coat: Coat | null;
  neck: number;
  chest: number;
  back: number;
  source: UploadSource;
};
export type UploadIssue = { line: number; message: string };
export type UploadPreview = {
  sheet: string;
  columns: { header: string; field: string }[];
  rows: UploadRow[];
  errors: UploadIssue[];
  newBreeds: string[];
};

type Field = "breed" | "weight" | "sex" | "coat" | "neck" | "chest" | "back" | "source";
export const FIELD_KO: Record<Field, string> = {
  breed: "견종",
  weight: "체중",
  sex: "성별",
  coat: "모질",
  neck: "목둘레",
  chest: "가슴둘레",
  back: "등길이",
  source: "출처",
};
export const TEMPLATE_HEADERS = ["견종", "체중(kg)", "성별", "모질", "목둘레(cm)", "가슴둘레(cm)", "등길이(cm)", "출처"];

// 긴 별칭부터 검사해야 "등길이"가 "등"보다 먼저 잡힌다
const ALIASES: [Field, string[]][] = [
  ["breed", ["견종명", "견종", "품종", "breed", "견"]],
  ["weight", ["몸무게", "체중", "무게", "weight", "kg"]],
  ["sex", ["성별", "sex", "gender"]],
  ["coat", ["털종류", "모질", "털", "coat"]],
  ["neck", ["목둘레", "neck", "목"]],
  ["chest", ["가슴둘레", "흉위", "chest", "가슴"]],
  ["back", ["등길이", "등장", "back", "length", "등"]],
  ["source", ["출처", "구분", "source"]],
];

export type HeaderMatch = { field: Field; scale: number };

/** 머리글 → 필드 + 단위 배율 (mm → ÷10, g → ÷1000) */
export function matchHeader(raw: string): HeaderMatch | null {
  const h = raw.toLowerCase().replace(/\s+/g, "");
  if (!h) return null;
  const unit = h.match(/\((mm|cm|kg|g)\)|\[(mm|cm|kg|g)\]|_(mm|cm|kg|g)$/);
  const u = unit ? (unit[1] ?? unit[2] ?? unit[3]) : null;
  const base = h.replace(/\(.*?\)|\[.*?\]|_(mm|cm|kg|g)$/g, "");
  for (const [field, aliases] of ALIASES) {
    const hit = aliases.some((a) => base === a) || aliases.some((a) => a.length >= 2 && base.includes(a));
    if (hit) {
      const scale = u === "mm" ? 0.1 : u === "g" ? 0.001 : 1;
      return { field, scale };
    }
  }
  return null;
}

export function parseNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const m = v.replace(/,/g, "").match(/-?\d+(\.\d+)?/);
  if (!m) return null;
  let n = Number(m[0]);
  if (/mm/i.test(v)) n /= 10;
  else if (/(?<![k])g\b|그램/i.test(v) && !/kg/i.test(v)) n /= 1000;
  return n;
}

export function parseSex(v: string): "m" | "f" | null {
  const s = v.trim().toLowerCase();
  if (!s) return null;
  if (/(^f$|^female|암|여|♀)/.test(s)) return "f";
  if (/(^m$|^male|수|남|♂)/.test(s)) return "m";
  return null;
}

export function parseCoat(v: string): Coat | null {
  const s = v.trim().toLowerCase();
  if (!s) return null;
  if (/이중|더블|double/.test(s)) return "double";
  if (/장모|long|긴/.test(s)) return "long";
  if (/단모|short|짧/.test(s)) return "short";
  return null;
}

export function parseSource(v: string): UploadSource {
  const s = v.trim().toLowerCase();
  if (/피팅|fitting/.test(s)) return "fitting";
  if (/외부|external|기타|문헌/.test(s)) return "external";
  return "consult";
}

const RANGE: Record<"weight" | "neck" | "chest" | "back", [number, number]> = {
  weight: [0.3, 100],
  neck: [8, 90],
  chest: [12, 160],
  back: [8, 130],
};

/** 셀 값(문자/숫자 혼합)의 2차원 배열 → 미리보기. 머리글 행은 처음 10행 안에서 찾는다. */
export function parseGrid(grid: unknown[][], sheet = "Sheet1"): Omit<UploadPreview, "newBreeds"> {
  const text = (v: unknown) => (v == null ? "" : String(v).trim());
  let headerIdx = -1;
  let best: (HeaderMatch | null)[] = [];
  for (let i = 0; i < Math.min(10, grid.length); i++) {
    const m = (grid[i] ?? []).map((c) => matchHeader(text(c)));
    const fields = new Set(m.filter(Boolean).map((x) => x!.field));
    if (fields.has("breed") && (fields.has("neck") || fields.has("chest") || fields.has("back")) && fields.size > new Set(best.filter(Boolean).map((x) => x!.field)).size) {
      headerIdx = i;
      best = m;
    }
  }
  const errors: UploadIssue[] = [];
  if (headerIdx < 0) {
    return { sheet, columns: [], rows: [], errors: [{ line: 0, message: "머리글 행을 찾지 못했습니다. 견종·체중·목둘레·가슴둘레·등길이 열이 필요합니다 (템플릿 참고)." }] };
  }
  // 같은 필드가 여러 열이면 첫 열만
  const col: Partial<Record<Field, { idx: number; scale: number }>> = {};
  best.forEach((m, idx) => {
    if (m && !col[m.field]) col[m.field] = { idx, scale: m.scale };
  });
  const missing = (["breed", "weight", "neck", "chest", "back"] as Field[]).filter((f) => !col[f]);
  if (missing.length) {
    return {
      sheet,
      columns: [],
      rows: [],
      errors: [{ line: headerIdx + 1, message: `필수 열이 없습니다: ${missing.map((f) => FIELD_KO[f]).join(", ")}` }],
    };
  }
  const columns = (Object.keys(col) as Field[]).map((f) => ({ header: text(grid[headerIdx][col[f]!.idx]), field: FIELD_KO[f] }));

  const rows: UploadRow[] = [];
  for (let i = headerIdx + 1; i < grid.length; i++) {
    const r = grid[i] ?? [];
    const line = i + 1;
    const get = (f: Field) => (col[f] ? r[col[f]!.idx] : undefined);
    if (r.every((c) => text(c) === "")) continue;
    const breed = text(get("breed")).replace(/\s+/g, " ");
    const nums = {} as Record<"weight" | "neck" | "chest" | "back", number | null>;
    const problems: string[] = [];
    if (!breed) problems.push("견종이 비어 있음");
    for (const f of ["weight", "neck", "chest", "back"] as const) {
      const n = parseNum(get(f));
      let v = n == null ? null : n * col[f]!.scale;
      // 단위가 안 적힌 그램 체중 (예: 4500) → kg
      if (f === "weight" && v != null && v > RANGE.weight[1] && v <= 100000) v = v / 1000;
      if (v != null) v = Math.round(v * 100) / 100;
      nums[f] = v;
      if (v == null) problems.push(`${FIELD_KO[f]} 숫자 아님`);
      else if (v < RANGE[f][0] || v > RANGE[f][1]) problems.push(`${FIELD_KO[f]} ${v} 범위 밖(${RANGE[f][0]}~${RANGE[f][1]})`);
    }
    if (problems.length) {
      errors.push({ line, message: problems.join(", ") });
      continue;
    }
    rows.push({
      line,
      breed,
      weightKg: nums.weight!,
      sex: parseSex(text(get("sex"))),
      coat: parseCoat(text(get("coat"))),
      neck: Math.round(nums.neck! * 10) / 10,
      chest: Math.round(nums.chest! * 10) / 10,
      back: Math.round(nums.back! * 10) / 10,
      source: parseSource(text(get("source"))),
    });
  }
  if (!rows.length && !errors.length) errors.push({ line: headerIdx + 2, message: "데이터 행이 없습니다." });
  return { sheet, columns, rows, errors };
}

/** exceljs 셀 값 → 원시 값 */
function cellRaw(v: unknown): unknown {
  if (v == null) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const o = v as { richText?: { text: string }[]; result?: unknown; text?: string };
    if (o.richText) return o.richText.map((t) => t.text).join("");
    if ("result" in o) return cellRaw(o.result);
    if (o.text != null) return o.text;
  }
  return null;
}

/** .xlsx 버퍼 → 미리보기 (첫 번째로 머리글이 잡히는 시트) */
export async function parseWorkbook(data: ArrayBuffer): Promise<Omit<UploadPreview, "newBreeds">> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  let first: Omit<UploadPreview, "newBreeds"> | null = null;
  for (const ws of wb.worksheets) {
    const grid: unknown[][] = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const vals = row.values as unknown[]; // 1-based
      grid[n - 1] = vals.slice(1).map(cellRaw);
    });
    for (let i = 0; i < grid.length; i++) grid[i] ??= [];
    const p = parseGrid(grid, ws.name);
    if (p.rows.length || (p.columns.length && !first)) return p;
    first ??= p;
  }
  return first ?? { sheet: "", columns: [], rows: [], errors: [{ line: 0, message: "시트가 없습니다." }] };
}
