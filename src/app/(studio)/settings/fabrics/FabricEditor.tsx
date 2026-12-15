"use client";
import { Fragment, useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { Button, Chips, cx, ErrorText, Field, Input, NumInput, Select } from "@/components/ui";
import { ReviewBadge } from "@/components/studio/adjust";
import { STRETCH_LABEL, type StretchType } from "@/lib/adjust";
import type { Fabric } from "@/lib/types";
import { saveFabric, type FabricInput, type FabricResult } from "./actions";

const toInput = (f: Fabric | null): FabricInput => ({
  name: f?.name ?? "",
  stretch_type: f?.stretch_type ?? "",
  stretch_x: f?.stretch_x != null ? String(f.stretch_x) : "",
  stretch_y: f?.stretch_y != null ? String(f.stretch_y) : "",
  thickness: f?.thickness ?? "",
  color_desc: f?.color_desc ?? "",
  pattern_desc: f?.pattern_desc ?? "",
  swatch: f?.swatch ?? "",
  is_active: f?.is_active ?? true,
  needs_review: f?.needs_review ?? true,
  note: f?.note ?? "",
});

function Form({ fabric, onDone }: { fabric: Fabric | null; onDone: () => void }) {
  const [v, setV] = useState<FabricInput>(() => toInput(fabric));
  const [res, setRes] = useState<FabricResult>({});
  const [pending, start] = useTransition();
  const set = (p: Partial<FabricInput>) => {
    setRes({});
    setV((x) => ({ ...x, ...p }));
  };
  return (
    <form
      className="space-y-6 border-t border-line py-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveFabric(v, fabric?.id ?? null);
          setRes(r);
          if (r.ok) onDone();
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="이름">
          <Input value={v.name} onChange={(e) => set({ name: e.target.value })} required />
        </Field>
        <Field label="두께">
          <Select value={v.thickness} onChange={(e) => set({ thickness: e.target.value })}>
            <option value="">-</option>
            {["얇음", "보통", "두꺼움"].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_120px_120px]">
        <Field label="신축 유형" hint="보정 규칙의 원단 조건으로 쓰여요">
          <Chips<StretchType> value={(v.stretch_type || null) as StretchType | null} onChange={(x) => set({ stretch_type: x ?? "" })} options={(Object.keys(STRETCH_LABEL) as StretchType[]).map((s) => ({ value: s, label: STRETCH_LABEL[s] }))} />
        </Field>
        <Field label="가로 신축률">
          <NumInput unit="%" value={v.stretch_x} onChange={(e) => set({ stretch_x: e.target.value })} />
        </Field>
        <Field label="세로 신축률">
          <NumInput unit="%" value={v.stretch_y} onChange={(e) => set({ stretch_y: e.target.value })} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_140px]">
        <Field label="색 설명" hint="가상 피팅 프롬프트에 들어가요">
          <Input value={v.color_desc} onChange={(e) => set({ color_desc: e.target.value })} placeholder="예: 부드러운 연핑크" />
        </Field>
        <Field label="무늬·질감 설명">
          <Input value={v.pattern_desc} onChange={(e) => set({ pattern_desc: e.target.value })} placeholder="예: 잔잔한 하트 프린트, 면 저지" />
        </Field>
        <Field label="화면 색">
          <div className="flex items-center gap-2">
            <input type="color" value={v.swatch || "#ffffff"} onChange={(e) => set({ swatch: e.target.value })} className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-line-strong bg-surface" aria-label="화면 색 고르기" />
            <Input value={v.swatch} onChange={(e) => set({ swatch: e.target.value })} placeholder="#F2C6D3" />
          </div>
        </Field>
      </div>
      <Field label="메모">
        <Input value={v.note} onChange={(e) => set({ note: e.target.value })} />
      </Field>
      <div className="flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={v.is_active} onChange={(e) => set({ is_active: e.target.checked })} className="size-4 accent-[var(--color-primary)]" />
          주문에서 선택 가능
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={v.needs_review} onChange={(e) => set({ needs_review: e.target.checked })} className="size-4 accent-[var(--color-primary)]" />
          확인 필요 (신축률 가안)
        </label>
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="ghost" onClick={onDone}>
            취소
          </Button>
          <Button type="submit" disabled={pending}>
            {pending ? "저장 중…" : "저장"}
          </Button>
        </div>
      </div>
      <ErrorText>{res.error}</ErrorText>
    </form>
  );
}

export function FabricEditor({ fabrics }: { fabrics: Fabric[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button size="sm" variant="secondary" onClick={() => setOpen("new")}>
          <Plus className="size-4" aria-hidden />
          원단 추가
        </Button>
      </div>
      {open === "new" && <Form fabric={null} onDone={() => setOpen(null)} />}
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="px-2 pb-2 font-medium">원단</th>
              <th className="px-2 pb-2 font-medium">신축</th>
              <th className="px-2 pb-2 text-right font-medium">가로/세로</th>
              <th className="px-2 pb-2 font-medium">두께</th>
              <th className="px-2 pb-2 font-medium">색·무늬 (가상 피팅)</th>
              <th className="px-2 pb-2" />
            </tr>
          </thead>
          <tbody>
            {fabrics.map((f) => (
              <Fragment key={f.id}>
                <tr className={cx("border-t border-line transition-colors hover:bg-subtle", !f.is_active && "opacity-50")}>
                  <td className="px-2 py-3">
                    <span className="flex items-center gap-2">
                      <span className="size-4 shrink-0 rounded border border-line-strong" style={{ background: f.swatch ?? "transparent" }} aria-hidden />
                      <span className="font-medium">{f.name}</span>
                      {f.needs_review && <ReviewBadge />}
                    </span>
                  </td>
                  <td className="px-2 py-3 text-ink-soft">{f.stretch_type ? STRETCH_LABEL[f.stretch_type] : "-"}</td>
                  <td className="px-2 py-3 text-right tabular-nums text-ink-soft">
                    {f.stretch_x ?? "-"} / {f.stretch_y ?? "-"}%
                  </td>
                  <td className="px-2 py-3 text-ink-soft">{f.thickness ?? "-"}</td>
                  <td className="px-2 py-3 text-[13px] text-muted">{[f.color_desc, f.pattern_desc].filter(Boolean).join(" · ") || "-"}</td>
                  <td className="px-2 py-3 text-right">
                    <Button size="sm" variant="ghost" onClick={() => setOpen(open === f.id ? null : f.id)}>
                      {open === f.id ? "닫기" : "수정"}
                    </Button>
                  </td>
                </tr>
                {open === f.id && (
                  <tr>
                    <td colSpan={6} className="px-2">
                      <Form fabric={f} onDone={() => setOpen(null)} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
