// 공용 UI 컴포넌트 — 기준: docs/design.md
// 내부 스튜디오: 8px 모서리, 카드 대신 Section(여백+구분선), 색은 드물게.
// 보호자 화면은 상위에 `.brand` 클래스가 있어 버튼·칩이 알약 모양(브랜드 톤)으로 바뀐다.
import Link from "next/link";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw } from "lucide-react";
import type { Grade } from "@/lib/validation";
import { GRADE_LABEL } from "@/lib/types";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

// ───────────────── 버튼 ─────────────────
type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-dark",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-subtle",
  ghost: "text-ink-soft hover:bg-subtle hover:text-ink",
  danger: "border border-line-strong bg-surface text-bad hover:bg-bad/5",
};
const SIZE = {
  sm: "h-8 px-3 text-[13px] [.brand_&]:h-10 [.brand_&]:px-4 [.brand_&]:text-sm",
  md: "h-9 px-4 text-sm [.brand_&]:h-12 [.brand_&]:px-6 [.brand_&]:text-[15px]",
  lg: "h-10 px-4 text-sm [.brand_&]:h-14 [.brand_&]:px-8 [.brand_&]:text-lg",
};
const btnBase =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 [.brand_&]:rounded-full";

export function Button({ variant = "primary", size = "md", className, ...p }: ComponentProps<"button"> & { variant?: BtnVariant; size?: keyof typeof SIZE }) {
  return <button {...p} className={cx(btnBase, BTN[variant], SIZE[size], className)} />;
}

export function ButtonLink({ variant = "primary", size = "md", className, ...p }: ComponentProps<typeof Link> & { variant?: BtnVariant; size?: keyof typeof SIZE }) {
  return <Link {...p} className={cx(btnBase, BTN[variant], SIZE[size], className)} />;
}

// ───────────────── 레이아웃 ─────────────────
/** 페이지 머리: 제목(20px) + 보조 정보 + 오른쪽 액션. 설명 문장은 넣지 않는다. */
export function PageHeader({ title, meta, right, back }: { title: ReactNode; meta?: ReactNode; right?: ReactNode; back?: ReactNode }) {
  return (
    <header className="mb-8">
      {back && <div className="mb-2">{back}</div>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {meta && <div className="mt-1 text-[13px] text-muted">{meta}</div>}
        </div>
        {right && <div className="flex items-center gap-2">{right}</div>}
      </div>
    </header>
  );
}

/** 섹션: 카드 대신 제목 + 구분선 + 여백. 연속되면 위에 구분선이 생긴다. */
export function Section({ title, desc, right, children, className }: { title?: ReactNode; desc?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("border-t border-line py-8 first:border-t-0 first:pt-0", className)}>
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {desc && <p className="mt-1 text-[13px] text-muted">{desc}</p>}
          </div>
          {right && <div className="flex items-center gap-2">{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** 이전 이름 호환 — Section 머리만 */
export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-4">
      <h2 className="text-sm font-semibold">{children}</h2>
      {right}
    </div>
  );
}

/** 프레임: 실제 "물체"(도면 미리보기, 입력 패널, 표)에만 쓴다 */
export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div {...p} className={cx("rounded-xl border border-line bg-surface p-6", className)} />;
}

/** 보조 설명 블록 (박스 대신 왼쪽 선) */
export function Note({ children, tone = "default", className }: { children: ReactNode; tone?: "default" | "primary"; className?: string }) {
  return <div className={cx("border-l-2 pl-4 text-sm leading-relaxed", tone === "primary" ? "border-primary" : "border-line-strong", className)}>{children}</div>;
}

// ───────────────── 폼 ─────────────────
export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-2 block text-[13px] font-medium text-ink-soft [.brand_&]:text-sm [.brand_&]:font-semibold [.brand_&]:text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "w-full h-10 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink outline-none transition-colors placeholder:text-muted hover:border-muted focus:border-primary focus:ring-2 focus:ring-primary/20 focus-visible:outline-none disabled:opacity-50 [.brand_&]:h-12 [.brand_&]:rounded-xl [.brand_&]:px-4 [.brand_&]:text-[16px]";

export function Input(p: ComponentProps<"input">) {
  return <input {...p} className={cx(inputCls, p.className)} />;
}

/** 숫자 키패드가 뜨는 cm 입력 */
export function NumInput({ unit = "cm", ...p }: ComponentProps<"input"> & { unit?: string }) {
  return (
    <div className="relative">
      <input type="number" inputMode="decimal" step="0.1" min="0" {...p} className={cx(inputCls, "pr-12 font-semibold tabular-nums [.brand_&]:text-lg", p.className)} />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-muted">{unit}</span>
    </div>
  );
}

export function Select(p: ComponentProps<"select">) {
  return <select {...p} className={cx(inputCls, "pr-8", p.className)} />;
}

export function Textarea(p: ComponentProps<"textarea">) {
  return (
    <textarea
      {...p}
      className={cx(
        "w-full rounded-lg border border-line-strong bg-surface p-3 text-sm text-ink outline-none placeholder:text-muted hover:border-muted focus:border-primary focus:ring-2 focus:ring-primary/20 focus-visible:outline-none [.brand_&]:rounded-xl [.brand_&]:p-4",
        p.className,
      )}
    />
  );
}

/** 선택 그룹 (라디오). 스튜디오: 테두리 버튼, 보호자 화면: 알약 칩 */
export function Chips<T extends string>({
  value,
  onChange,
  options,
  name,
  allowNone = true,
}: {
  value: T | null | undefined;
  onChange: (v: T | null) => void;
  options: { value: T; label: string }[];
  name?: string;
  allowNone?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={name}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            type="button"
            key={o.value}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(on && allowNone ? null : o.value)}
            className={cx(
              "h-9 rounded-lg border px-3 text-[13px] font-medium transition-colors",
              "[.brand_&]:h-10 [.brand_&]:rounded-full [.brand_&]:px-4 [.brand_&]:text-sm",
              on ? "border-primary bg-primary-soft text-ink" : "border-line-strong bg-surface text-ink-soft hover:border-muted hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
export const Segmented = Chips;

// ───────────────── 상태 표시 ─────────────────
const GRADE_TEXT: Record<Grade, string> = { ok: "text-ok", warn: "text-warn", remeasure: "text-bad" };
const GRADE_ICON = { ok: CheckCircle2, warn: AlertTriangle, remeasure: RotateCcw };

/** 판정 — 색만으로 구분하지 않도록 아이콘 + 글자. 배경 없이 글자색만 */
export function GradeBadge({ grade, size = "md" }: { grade: Grade; size?: "sm" | "md" | "lg" }) {
  const Icon = GRADE_ICON[grade];
  return (
    <span className={cx("inline-flex items-center gap-1 font-semibold", GRADE_TEXT[grade], size === "sm" ? "text-xs" : size === "lg" ? "text-[15px]" : "text-[13px]")}>
      <Icon className={size === "lg" ? "size-5" : size === "sm" ? "size-3.5" : "size-4"} aria-hidden />
      {GRADE_LABEL[grade]}
    </span>
  );
}

const DOT = { gray: "bg-muted", primary: "bg-primary", ok: "bg-ok", warn: "bg-warn", bad: "bg-bad" } as const;
/** 상태 점 + 글자 */
export function StatusDot({ tone = "gray", children }: { tone?: keyof typeof DOT; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-[13px] text-ink-soft">
      <span className={cx("size-2 rounded-full", DOT[tone])} aria-hidden />
      {children}
    </span>
  );
}

export function Badge({ children, tone = "gray" }: { children: ReactNode; tone?: "pink" | "beige" | "butter" | "gray" }) {
  const t = { pink: "bg-primary-soft text-ink", beige: "bg-brand-beige-soft text-ink", butter: "bg-brand-butter text-ink", gray: "bg-subtle text-ink-soft" }[tone];
  return <span className={cx("inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium", t)}>{children}</span>;
}

// ───────────────── 빈 상태 ─────────────────
export function EmptyState({ icon: Icon, title, desc, action }: { icon?: ComponentType<{ className?: string }>; title: string; desc?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      {Icon && (
        <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-subtle text-muted">
          <Icon className="size-6" aria-hidden />
        </span>
      )}
      <p className="text-[15px] font-semibold">{title}</p>
      {desc && <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-muted">{desc}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/** 이전 이름 호환 */
export function Empty({ children }: { children: ReactNode }) {
  return <EmptyState title={typeof children === "string" ? children : ""} desc={typeof children === "string" ? undefined : children} />;
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p className="mt-2 text-[13px] font-medium text-bad" role="alert">
      {children}
    </p>
  );
}

export function fmtDateTime(s: string | null | undefined) {
  if (!s) return "-";
  return new Date(s).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
