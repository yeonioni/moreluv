"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Printer } from "lucide-react";
import { Button, ButtonLink, Chips, EmptyState, StatusDot, cx } from "@/components/ui";
import { PDF_FORMAT_LABEL, type PdfFormat } from "@/lib/pdf/labels";
import { STATUS_LABEL, type OrderStatus } from "@/lib/types";

type Row = { id: string; orderNo: string; pet: string; breed: string; status: OrderStatus; createdAt: string };

export function BatchPrint({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(() => new Set(rows.filter((r) => r.status === "pattern").map((r) => r.id)));
  const [format, setFormat] = useState<PdfFormat>("a4");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  if (!rows.length)
    return (
      <EmptyState
        icon={Printer}
        title="출력할 주문이 없어요"
        desc="검증을 통과해 패턴이 만들어진 주문이 여기에 나타납니다."
        action={
          <ButtonLink href="/orders" variant="secondary" size="sm">
            주문 보기
          </ButtonLink>
        }
      />
    );
  const toggle = (id: string) => setSel((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));

  async function go() {
    setBusy(true);
    setErr(undefined);
    try {
      const res = await fetch(`/api/pdf?ids=${[...sel].join(",")}&format=${format}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "PDF 생성 실패");
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = decodeURIComponent(res.headers.get("Content-Disposition")?.split("''")[1] ?? "patterns.pdf");
      a.click();
      URL.revokeObjectURL(a.href);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <ul className="-mx-2">
        {rows.map((r) => {
          const on = sel.has(r.id);
          return (
            <li key={r.id} className="border-t border-line first:border-t-0">
              <label className={cx("flex cursor-pointer items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-subtle", on && "bg-subtle/60")}>
                <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={on} onChange={() => toggle(r.id)} />
                <span className="w-28 shrink-0 font-mono text-xs text-ink-soft">{r.orderNo}</span>
                <span className="min-w-0 truncate text-sm">
                  <span className="font-semibold">{r.pet}</span>
                  {r.breed && <span className="ml-2 text-[13px] text-muted">{r.breed}</span>}
                </span>
                <span className="ml-auto shrink-0">
                  <StatusDot tone={r.status === "pattern" ? "primary" : "ok"}>{STATUS_LABEL[r.status]}</StatusDot>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="sticky bottom-0 mt-6 flex flex-wrap items-center gap-4 border-t border-line bg-canvas py-4">
        <span className="text-sm">
          <b className="font-semibold tabular-nums">{sel.size}</b>
          <span className="text-muted">건 선택</span>
        </span>
        <Chips value={format} onChange={(v) => v && setFormat(v)} name="용지" options={(Object.keys(PDF_FORMAT_LABEL) as PdfFormat[]).map((f) => ({ value: f, label: PDF_FORMAT_LABEL[f] }))} />
        <Button className="ml-auto" onClick={go} disabled={busy || !sel.size}>
          <Download className="size-4" aria-hidden />
          {busy ? "만드는 중…" : "묶어서 PDF 내려받기"}
        </Button>
        {err && (
          <p className="w-full text-[13px] font-medium text-bad" role="alert">
            {err}
          </p>
        )}
      </div>
    </div>
  );
}
