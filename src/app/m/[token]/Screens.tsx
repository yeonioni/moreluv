// 보호자 화면 공용 레이아웃·상태 화면 (서버·클라이언트 양쪽에서 사용)
import Image from "next/image";
import type { ReactNode } from "react";
import { AlertCircle, Clock, Heart } from "lucide-react";

export function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="brand flex flex-1 flex-col bg-bg text-ink">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-6">
        <header className="flex h-20 items-center justify-center">
          <Image src="/brand/logo.png" alt="more luv" width={100} height={56} priority />
        </header>
        {children}
      </div>
    </main>
  );
}

export function PhotoCard({ src, alt, priority }: { src: "front" | "back"; alt: string; priority?: boolean }) {
  const size = src === "front" ? { width: 1686, height: 1812 } : { width: 1646, height: 1810 };
  return (
    <div className="overflow-hidden rounded-[16px] bg-photo">
      <Image
        src={`/brand/photo_${src}.jpg`}
        alt={alt}
        {...size}
        priority={priority}
        sizes="(max-width: 448px) 100vw, 448px"
        className="mx-auto h-auto max-h-[44dvh] w-auto object-contain"
      />
    </div>
  );
}

/** 하트 두 개 — 로고 톤 (핑크·베이지 + ink 외곽선). 완료 화면에만 절제해서 사용 */
export function Hearts({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 32" className={className} aria-hidden>
      <path d="M17 28 C6 20 3 14 3 10 a7 7 0 0 1 14-2 a7 7 0 0 1 14 2 c0 4-3 10-14 18z" fill="#E7C8D3" stroke="#454243" strokeWidth="2" strokeLinejoin="round" />
      <path d="M45 26 C36 19 33 14 33 11 a6 6 0 0 1 12-2 a6 6 0 0 1 12 2 c0 3-3 8-12 15z" fill="#F0DFCD" stroke="#454243" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

const ICON = { alert: AlertCircle, clock: Clock, heart: Heart };

export function StatusScreen({
  icon,
  title,
  desc,
  photo,
  children,
}: {
  icon: keyof typeof ICON;
  title: string;
  desc: ReactNode;
  photo?: boolean;
  children?: ReactNode;
}) {
  const Icon = ICON[icon];
  return (
    <section className="flex flex-1 flex-col gap-5 pt-2">
      {photo && <PhotoCard src="back" alt="몰럽 옷을 입은 강아지 뒷모습" />}
      <div className="rounded-[16px] bg-brand-beige-soft p-6 text-center">
        {icon === "heart" ? (
          <Hearts className="mx-auto h-8 w-16" />
        ) : (
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-white">
            <Icon className="size-6 text-primary" aria-hidden />
          </span>
        )}
        <h1 className="mt-4 text-xl font-bold">{title}</h1>
        <div className="mt-2 text-[15px] leading-relaxed text-ink-soft">{desc}</div>
        {children}
      </div>
    </section>
  );
}
