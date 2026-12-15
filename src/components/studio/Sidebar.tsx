"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BookOpen, ClipboardList, Dog, LogOut, Menu, Plus, Printer, Scissors, Shirt, SlidersHorizontal, X } from "lucide-react";
import { cx } from "@/components/ui";
import { logout } from "@/app/login/actions";

type Item = { href: string; label: string; icon: typeof ClipboardList; count?: number; match?: (p: string) => boolean };

function NavLink({ item, onNavigate }: { item: Item; onNavigate?: () => void }) {
  const path = usePathname();
  const on = item.match ? item.match(path) : path === item.href || path.startsWith(item.href + "/");
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={on ? "page" : undefined}
      className={cx(
        "group relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
        on ? "bg-surface font-semibold text-ink" : "text-ink-soft hover:bg-subtle hover:text-ink",
      )}
    >
      {on && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" aria-hidden />}
      <Icon className={cx("size-4 shrink-0", on ? "text-primary" : "text-muted group-hover:text-ink-soft")} aria-hidden />
      <span className="flex-1 truncate">{item.label}</span>
      {!!item.count && <span className="min-w-5 rounded-md bg-primary-soft px-1.5 text-center text-xs font-semibold tabular-nums text-ink">{item.count}</span>}
    </Link>
  );
}

function Group({ label, items, onNavigate }: { label: string; items: Item[]; onNavigate?: () => void }) {
  return (
    <div>
      <p className="mb-1 px-3 text-xs font-medium text-muted">{label}</p>
      <div className="space-y-1">
        {items.map((i) => (
          <NavLink key={i.href} item={i} onNavigate={onNavigate} />
        ))}
      </div>
    </div>
  );
}

function Panel({ staff, pending, onNavigate }: { staff: string; pending: number; onNavigate?: () => void }) {
  const work: Item[] = [
    { href: "/orders", label: "주문", icon: ClipboardList, count: pending, match: (p) => p === "/orders" || (p.startsWith("/orders/") && p !== "/orders/new") },
    { href: "/print", label: "일괄 출력", icon: Printer },
  ];
  const data: Item[] = [{ href: "/breeds", label: "견종 DB", icon: Dog }];
  const settings: Item[] = [
    { href: "/settings", label: "공식·패턴 설정", icon: SlidersHorizontal, match: (p) => p === "/settings" },
    { href: "/settings/adjust", label: "보정 규칙", icon: Scissors },
    { href: "/settings/fabrics", label: "원단", icon: Shirt },
    { href: "/settings/guides", label: "측정 가이드", icon: BookOpen },
  ];
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-24 items-center justify-center px-6">
        <Image src="/brand/logo.png" alt="more luv" width={107} height={60} priority />
      </div>
      <div className="px-4">
        <Link
          href="/orders/new"
          onClick={onNavigate}
          className="flex h-9 items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-on-primary transition-colors hover:bg-primary-dark"
        >
          <Plus className="size-4" aria-hidden />새 주문
        </Link>
      </div>
      <nav className="mt-6 flex-1 space-y-6 overflow-y-auto px-4" aria-label="주 메뉴">
        <Group label="작업" items={work} onNavigate={onNavigate} />
        <Group label="데이터" items={data} onNavigate={onNavigate} />
        <Group label="설정" items={settings} onNavigate={onNavigate} />
      </nav>
      <div className="flex items-center gap-3 border-t border-line px-4 py-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[13px] font-semibold text-ink" aria-hidden>
          {staff.slice(0, 1)}
        </span>
        <span className="flex-1 truncate text-sm font-medium">{staff}</span>
        <form action={logout}>
          <button className="flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-subtle hover:text-ink" title="로그아웃" aria-label="로그아웃">
            <LogOut className="size-4" aria-hidden />
          </button>
        </form>
      </div>
    </div>
  );
}

export function Sidebar({ staff, pending }: { staff: string; pending: number }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      {/* 데스크톱 */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-line bg-sidebar lg:block">
        <Panel staff={staff} pending={pending} />
      </aside>

      {/* 태블릿·모바일 상단 바 */}
      <div className="no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-canvas/95 px-4 backdrop-blur lg:hidden">
        <button onClick={() => setOpen(true)} className="flex size-9 items-center justify-center rounded-lg text-ink-soft hover:bg-subtle" aria-label="메뉴 열기">
          <Menu className="size-5" aria-hidden />
        </button>
        <Image src="/brand/logo.png" alt="more luv" width={64} height={36} />
        <span className="flex-1" />
        {path !== "/orders/new" && (
          <Link href="/orders/new" className="flex h-9 items-center gap-1 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary">
            <Plus className="size-4" aria-hidden />새 주문
          </Link>
        )}
      </div>
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <button className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} aria-label="메뉴 닫기" />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-line bg-sidebar shadow-lg">
            <button onClick={() => setOpen(false)} className="absolute right-3 top-4 flex size-8 items-center justify-center rounded-lg text-muted hover:bg-subtle" aria-label="메뉴 닫기">
              <X className="size-4" aria-hidden />
            </button>
            <Panel staff={staff} pending={pending} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
    </>
  );
}
