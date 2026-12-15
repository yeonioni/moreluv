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

export type CustomerView =
  | { kind: "invalid" }
  | { kind: "expired"; petName: string }
  | { kind: "closed"; petName: string; submittedAt: string | null }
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
    };

export type SubmitBody = {
  pet: { name: string; breed: string; sex: "m" | "f" | null; coat: Coat | null };
  weightKg: number;
  values: Partial<Record<string, number>>; // neck/chest/back + 추가 부위
  meta: {
    overrides: Record<string, number>; // "이 값이 맞아요" 누른 횟수 (부위별)
    warnings: Record<string, number>; // 범위 경고가 뜬 횟수 (부위별)
  };
};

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
