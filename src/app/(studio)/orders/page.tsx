import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Download, Plus, ShieldCheck } from "lucide-react";
import { listOrders } from "@/lib/server/repo";
import { db } from "@/lib/server/supabase";
import { STATUS_LABEL, STATUS_ORDER, type OrderStatus } from "@/lib/types";
import { DESIGN_LABEL } from "@/lib/pattern";
import { ButtonLink, cx, EmptyState, fmtDateTime, GradeBadge, PageHeader, StatusDot } from "@/components/ui";
import { countBlockedErrors, type Grade } from "@/lib/validation";

export const metadata: Metadata = { title: "주문" };
export const dynamic = "force-dynamic";

const TABS: { key: string; label: string }[] = [
  { key: "active", label: "진행 중" },
  ...STATUS_ORDER.map((s) => ({ key: s, label: STATUS_LABEL[s] })),
  { key: "all", label: "전체" },
];

const STATUS_TONE: Record<OrderStatus, "gray" | "primary" | "ok" | "warn" | "bad"> = {
  input: "warn",
  validate: "primary",
  pattern: "primary",
  printed: "ok",
  made: "ok",
  fitted: "gray",
  canceled: "gray",
};

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "active" } = await searchParams;
  const [orders, statusRows, allMs] = await Promise.all([
    listOrders(status === "all" ? null : (status as OrderStatus | "active")),
    db().from("mlv_orders").select("status"),
    // 1-2 측정 오류 사전 차단: 재측정 요청 후 값이 바뀐 주문 수
    db().from("mlv_measurements").select("order_id, created_at, neck_cm, chest_cm, back_cm, validations:mlv_validations(grade, created_at)").limit(5000),
  ]);
  const blocked = countBlockedErrors((allMs.data ?? []) as Parameters<typeof countBlockedErrors>[0]);
  const counts = new Map<string, number>();
  for (const r of (statusRows.data ?? []) as { status: OrderStatus }[]) {
    counts.set(r.status, (counts.get(r.status) ?? 0) + 1);
    counts.set("all", (counts.get("all") ?? 0) + 1);
    if (r.status !== "fitted" && r.status !== "canceled") counts.set("active", (counts.get("active") ?? 0) + 1);
  }

  // 주문별 최신 검증 판정
  const grades = new Map<string, Grade>();
  if (orders.length) {
    const r = await db()
      .from("mlv_measurements")
      .select("order_id, created_at, validations:mlv_validations(grade, created_at)")
      .in("order_id", orders.map((o) => o.id))
      .order("created_at", { ascending: true });
    for (const m of (r.data ?? []) as { order_id: string; validations: { grade: Grade; created_at: string }[] }[]) {
      const v = [...m.validations].sort((a, b) => a.created_at.localeCompare(b.created_at)).pop();
      if (v) grades.set(m.order_id, v.grade);
    }
  }
  const total = counts.get("all") ?? 0;

  return (
    <>
      <PageHeader
        title="주문"
        meta={total ? `전체 ${total}건` : undefined}
        right={
          total > 0 && (
            <ButtonLink href="/api/orders/csv" prefetch={false} variant="secondary" size="sm">
              <Download className="size-4" aria-hidden />
              CSV
            </ButtonLink>
          )
        }
      />

      {blocked.flagged > 0 && (
        <div className="mb-8 flex flex-wrap items-center gap-x-10 gap-y-4 border-b border-line pb-6">
          <div className="flex items-center gap-4">
            <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-primary">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-xs text-muted">측정 오류 사전 차단</p>
              <p className="text-2xl font-semibold tabular-nums">
                {blocked.blocked}
                <span className="ml-1 text-sm font-normal text-muted">건</span>
              </p>
            </div>
          </div>
          <p className="max-w-md text-[13px] leading-relaxed text-ink-soft">
            검증이 재측정을 요청한 주문 {blocked.flagged}건 중 {blocked.blocked}건은 다시 잰 값이 달라졌어요 — 잘못 잰 치수로 옷을 만들기 전에 걸러낸 건수입니다.
          </p>
        </div>
      )}

      <nav className="-mx-1 mb-6 flex gap-1 overflow-x-auto border-b border-line" aria-label="상태 필터">
        {TABS.map((t) => {
          const on = status === t.key;
          const n = counts.get(t.key) ?? 0;
          return (
            <Link
              key={t.key}
              href={`/orders?status=${t.key}`}
              aria-current={on ? "page" : undefined}
              className={cx(
                "relative flex h-10 shrink-0 items-center gap-2 px-3 text-sm transition-colors",
                on ? "font-semibold text-ink" : "text-muted hover:text-ink",
              )}
            >
              {t.label}
              {n > 0 && <span className={cx("text-xs tabular-nums", on ? "text-ink-soft" : "text-muted")}>{n}</span>}
              {on && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-primary" aria-hidden />}
            </Link>
          );
        })}
      </nav>

      {!orders.length ? (
        total === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="아직 주문이 없어요"
            desc="상담 중 치수를 바로 입력하거나, 보호자에게 측정 링크를 보내 첫 주문을 시작하세요."
            action={
              <ButtonLink href="/orders/new">
                <Plus className="size-4" aria-hidden />새 주문
              </ButtonLink>
            }
          />
        ) : (
          <EmptyState icon={ClipboardList} title={`'${TABS.find((t) => t.key === status)?.label ?? ""}' 상태인 주문이 없어요`} action={<ButtonLink href="/orders?status=all" variant="secondary" size="sm">전체 보기</ButtonLink>} />
        )
      ) : (
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-2 pb-3 font-medium">주문번호</th>
                <th className="px-2 pb-3 font-medium">반려견</th>
                <th className="px-2 pb-3 font-medium">디자인</th>
                <th className="px-2 pb-3 font-medium">상태</th>
                <th className="px-2 pb-3 font-medium">검증</th>
                <th className="px-2 pb-3 text-right font-medium">생성</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => {
                const g = grades.get(o.id);
                const href = `/orders/${o.id}`;
                return (
                  <tr key={o.id} className="group border-t border-line transition-colors hover:bg-subtle">
                    <td className="p-0">
                      <Link href={href} className="block px-2 py-4 font-mono text-xs text-ink-soft group-hover:text-ink">
                        {o.order_no}
                      </Link>
                    </td>
                    <td className="p-0">
                      <Link href={href} className="block px-2 py-3">
                        <span className="font-semibold">{o.pet.name}</span>
                        <span className="ml-2 text-[13px] text-muted">{o.pet.breed?.name_ko ?? o.pet.breed_text ?? ""}</span>
                        {o.pet.owner_name && <span className="mt-0.5 block text-xs text-muted">{o.pet.owner_name}</span>}
                      </Link>
                    </td>
                    <td className="p-0">
                      <Link href={href} className="block px-2 py-4 text-ink-soft">
                        {DESIGN_LABEL[o.design]}
                      </Link>
                    </td>
                    <td className="p-0">
                      <Link href={href} className="block px-2 py-4">
                        <StatusDot tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</StatusDot>
                      </Link>
                    </td>
                    <td className="p-0">
                      <Link href={href} className="block px-2 py-4">
                        {g ? <GradeBadge grade={g} size="sm" /> : <span className="text-xs text-muted">—</span>}
                      </Link>
                    </td>
                    <td className="p-0">
                      <Link href={href} className="block px-2 py-4 text-right text-xs tabular-nums text-muted">
                        {fmtDateTime(o.created_at)}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
