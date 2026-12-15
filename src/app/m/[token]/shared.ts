// 보호자 측정 마법사 — 서버(API·customer.ts)와 클라이언트가 함께 쓰는 타입·상수. 서버 전용 코드 없음.
import type { Coat, Grade, Part } from "@/lib/validation";

/** 보호자에게 보여주는 가이드 (내부 id 등은 빼고) */
export type PublicGuide = {
  key: string;
  title: string;
  description: string;
  mistakes: string[];
  image: string | null;
  video: string | null;
  /** neck/chest/back — 검증·패턴에 쓰는 필수 부위 */
  core: boolean;
};

/** 견종별 측정 팁 (mlv_breed_tips) */
export type BreedTip = { breed: string; part: string; tip: string };

/** 보호자가 고른(적은) 견종에 맞는 팁만 — "토이푸들"처럼 견종명을 포함해도 매칭 */
export function tipsFor(tips: BreedTip[], breed: string, part: string): string[] {
  const b = breed.replace(/\s+/g, "").toLowerCase();
  if (b.length < 2) return [];
  return tips
    .filter((t) => t.part === part)
    .filter((t) => {
      const n = t.breed.replace(/\s+/g, "").toLowerCase();
      return n === b || b.includes(n) || (n.includes(b) && b.length >= 2);
    })
    .map((t) => t.tip);
}

/** 1-1 측정 전 체크리스트 — 모두 체크해야 다음으로 */
export const CHECKLIST = [
  { key: "stand", title: "네 발로 서 있는 자세", desc: "앉거나 누우면 값이 달라져요" },
  { key: "finger", title: "줄자에 손가락 1개 여유", desc: "조이지도 느슨하지도 않게" },
  { key: "fur", title: "장모·이중모는 털을 눌러서", desc: "털 위로 재면 1~2cm 크게 나와요" },
  { key: "twice", title: "2번 재서 비교하기", desc: "다르면 한 번 더 — 비슷한 값을 입력" },
] as const;

export type FittingView = { enabled: boolean; left: number; fabrics: { id: string; name: string; swatch: string | null }[] };

export type CustomerView =
  | { kind: "invalid" }
  | { kind: "expired"; petName: string }
  | { kind: "closed"; petName: string; submittedAt: string | null; fitting?: FittingView | null }
  | {
      kind: "open";
      petName: string;
      breed: string;
      sex: "m" | "f" | null;
      coat: Coat | null;
      weightKg: number | null;
      /** 보호자가 지난번 입력한 값 (재측정 시 참고용) */
      values: Partial<Record<string, number>>;
      guides: PublicGuide[];
      submittedAt: string | null;
      /** new = 첫 입력, remeasure = 재측정 요청 상태, done = 제출 완료(재제출 불가) */
      phase: "new" | "remeasure" | "done";
      remeasureParts: string[];
      message: string | null;
      remeasureLeft: number;
      /** 견종별 측정 팁 전체 (클라이언트에서 입력한 견종으로 고름) */
      tips: BreedTip[];
      /** 1-3 가상 피팅 (OPENAI_API_KEY 있을 때만) */
      fitting: FittingView | null;
    };

export type SubmitBody = {
  pet: { name: string; breed: string; sex: "m" | "f" | null; coat: Coat | null };
  weightKg: number;
  values: Partial<Record<string, number>>; // neck/chest/back + 추가 부위
  meta: {
    overrides: Record<string, number>; // "이 값이 맞아요" 누른 횟수 (부위별)
    warnings: Record<string, number>; // 범위 경고가 뜬 횟수 (부위별)
  };
  /** 부위별 측정 사진 (선택) — 업로드 API 가 돌려준 Storage 경로 */
  photos?: Record<string, string>;
};

export type PhotoResult = { ok: true; path: string; url: string | null } | { ok: false; error: string };

export type SubmitResult =
  | { ok: true; grade: Grade; next: "done" | "remeasure"; remeasureParts: string[]; message: string | null; remeasureLeft: number }
  | { ok: false; error: string };

export const CORE_PARTS: Part[] = ["neck", "chest", "back"];
export const MAX_REMEASURE = 2;
export const WEIGHT_RANGE: [number, number] = [0.3, 80];
export const CM_RANGE: [number, number] = [5, 150];

/** PRD F10 공통 측정 팁 (가이드 첫 화면) */
export const COMMON_TIPS = [
  "네 발로 똑바로 선 자세에서 재 주세요 (앉거나 누우면 값이 달라져요)",
  "줄자는 손가락 1개 들어갈 정도로 — 조이지도 느슨하지도 않게",
  "장모·이중모는 털을 살짝 눌러 몸에 붙인 상태로 재 주세요",
  "부위마다 2번 재서 다르면 한 번 더 — 비슷한 값을 입력해 주세요",
  "줄자가 없으면 끈으로 재고 자로 길이를 확인해 주세요",
  "혼자 어려우면 한 분은 간식으로 시선을 끌어 주세요",
];
