"use client";
import { useActionState, useState, useTransition } from "react";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { Button, ErrorText } from "@/components/ui";
import { COAT_LABEL } from "@/lib/types";
import { commitUpload, previewUpload, type ActionState } from "./actions";
import { OkText } from "./BreedForms";
import type { UploadPreview } from "./excel";

const SRC_KO = { consult: "상담", fitting: "피팅", external: "외부" } as const;

export function ExcelUpload() {
  const [preview, action, parsing] = useActionState(previewUpload, null);
  const [result, setResult] = useState<ActionState>({});
  const [committedFor, setCommittedFor] = useState<UploadPreview | null>(null);
  const [saving, start] = useTransition();

  const p = preview && !("error" in preview) ? preview : null;
  const done = p != null && committedFor === p;

  return (
    <div>
      <form action={action} className="flex flex-wrap items-center gap-2" onChange={() => setResult({})}>
        <label className="flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink-soft transition-colors hover:border-muted focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
          <FileSpreadsheet className="size-4 shrink-0 text-muted" aria-hidden />
          <input
            type="file"
            name="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            required
            aria-label="엑셀 파일 (.xlsx)"
            className="min-w-0 flex-1 text-sm file:mr-3 file:h-7 file:cursor-pointer file:rounded-md file:border-0 file:bg-subtle file:px-3 file:text-[13px] file:font-medium file:text-ink"
          />
        </label>
        <Button type="submit" variant={p ? "secondary" : "primary"} disabled={parsing}>
          <Upload className="size-4" aria-hidden />
          {parsing ? "읽는 중…" : "미리보기"}
        </Button>
        <a
          href="/api/breeds/template"
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-ink-soft transition-colors hover:bg-subtle hover:text-ink"
        >
          <Download className="size-4" aria-hidden />
          템플릿
        </a>
      </form>
      <p className="mt-2 text-[13px] text-muted">
        머리글: 견종 · 체중 · 성별 · 모질 · 목둘레 · 가슴둘레 · 등길이 · 출처 — 순서·표기 자유, mm·g는 자동 변환. 없는 견종은 자동 추가, 출처가 비면 &lsquo;상담&rsquo;.
      </p>

      {preview && "error" in preview && <ErrorText>{preview.error}</ErrorText>}

      {p && (
        <div className="mt-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold">시트 &lsquo;{p.sheet}&rsquo;</h3>
            <p className="mt-1 text-[13px] text-ink-soft">
              저장 가능 <b className="font-semibold tabular-nums text-ink">{p.rows.length}</b>행
              {p.errors.length > 0 && (
                <>
                  {" · "}
                  <span className="text-bad">
                    오류 <b className="font-semibold tabular-nums">{p.errors.length}</b>행 (건너뜀)
                  </span>
                </>
              )}
              {p.newBreeds.length > 0 && (
                <>
                  {" · "}새 견종 <b className="font-semibold tabular-nums text-ink">{p.newBreeds.length}</b>종: {p.newBreeds.join(", ")}
                </>
              )}
            </p>
            {p.columns.length > 0 && <p className="mt-1 text-xs text-muted">인식한 열: {p.columns.map((c) => `${c.header} → ${c.field}`).join(" · ")}</p>}
          </div>
          {p.errors.length > 0 && (
            <ul className="max-h-40 space-y-1 overflow-auto border-l-2 border-bad pl-4 text-[13px] text-bad">
              {p.errors.map((e, i) => (
                <li key={i}>
                  {e.line ? `${e.line}행: ` : ""}
                  {e.message}
                </li>
              ))}
            </ul>
          )}
          {p.rows.length > 0 && (
            <div className="max-h-80 overflow-auto rounded-xl border border-line bg-surface">
              <table className="w-full text-sm tabular-nums">
                <thead className="sticky top-0 bg-subtle text-xs text-muted">
                  <tr>
                    {(
                      [
                        ["행", true],
                        ["견종", false],
                        ["체중", true],
                        ["성별", false],
                        ["모질", false],
                        ["목", true],
                        ["가슴", true],
                        ["등길이", true],
                        ["출처", false],
                      ] as const
                    ).map(([h, num]) => (
                      <th key={h} className={`px-3 py-2 font-medium ${num ? "text-right" : "text-left"}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {p.rows.map((r) => (
                    <tr key={r.line} className="border-t border-line hover:bg-subtle">
                      <td className="px-3 py-2 text-right text-xs text-muted">{r.line}</td>
                      <td className="px-3 py-2">
                        {r.breed}
                        {p.newBreeds.includes(r.breed) && <span className="ml-2 text-xs text-primary">신규</span>}
                      </td>
                      <td className="px-3 py-2 text-right">{r.weightKg}kg</td>
                      <td className="px-3 py-2 text-ink-soft">{r.sex === "m" ? "수" : r.sex === "f" ? "암" : "—"}</td>
                      <td className="px-3 py-2 text-ink-soft">{r.coat ? COAT_LABEL[r.coat] : "—"}</td>
                      <td className="px-3 py-2 text-right">{r.neck}</td>
                      <td className="px-3 py-2 text-right">{r.chest}</td>
                      <td className="px-3 py-2 text-right">{r.back}</td>
                      <td className="px-3 py-2 text-ink-soft">{SRC_KO[r.source]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {p.rows.length > 0 && (
            <Button
              disabled={saving || done}
              onClick={() =>
                start(async () => {
                  const r = await commitUpload(p.rows);
                  setResult(r);
                  if (r.ok) setCommittedFor(p);
                })
              }
            >
              {saving ? "저장 중…" : done ? "저장 완료" : `${p.rows.length}행 저장`}
            </Button>
          )}
          <ErrorText>{result.error}</ErrorText>
          <OkText>{result.ok}</OkText>
        </div>
      )}
    </div>
  );
}
