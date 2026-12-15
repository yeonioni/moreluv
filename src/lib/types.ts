// DB 행 타입 (mlv_ 테이블) — 클라이언트 컴포넌트에서도 import 가능 (서버 전용 코드 없음)
import type { Coat, Grade, ValidationResult } from "./validation";
import type { Design } from "./pattern";

export type OrderStatus = "input" | "validate" | "pattern" | "printed" | "made" | "fitted" | "canceled";
export const STATUS_LABEL: Record<OrderStatus, string> = {
  input: "실측 입력 대기",
  validate: "검증",
  pattern: "패턴 생성",
  printed: "출력 완료",
  made: "제작 완료",
  fitted: "피팅 완료",
  canceled: "취소",
};
export const STATUS_ORDER: OrderStatus[] = ["input", "validate", "pattern", "printed", "made", "fitted"];

export const COAT_LABEL: Record<Coat, string> = { short: "단모", long: "장모", double: "이중모" };
export const GRADE_LABEL: Record<Grade, string> = { ok: "정상", warn: "주의", remeasure: "재측정 필요" };

export type Breed = {
  id: string;
  name_ko: string;
  name_en: string | null;
  body_type: string | null;
  default_coat: Coat | null;
  created_at: string;
};

export type BreedMeasurement = {
  id: string;
  breed_id: string;
  weight_kg: number;
  sex: "m" | "f" | null;
  coat: Coat | null;
  neck_cm: number;
  chest_cm: number;
  back_cm: number;
  source: "consult" | "fitting" | "external" | "seed";
  order_id: string | null;
  created_at: string;
};

export type Pet = {
  id: string;
  owner_name: string | null;
  owner_contact: string | null;
  name: string;
  breed_id: string | null;
  breed_text: string | null;
  sex: "m" | "f" | null;
  coat: Coat | null;
  foreleg_type: "narrow" | "wide" | null;
  memo: string | null;
  created_at: string;
};

export type Order = {
  id: string;
  order_no: string;
  pet_id: string;
  design: Design;
  status: OrderStatus;
  rule_version_id: string | null;
  adjust_version_id: string | null;
  fabric_id: string | null;
  voc: string | null;
  measure_token: string | null;
  measure_token_expires_at: string | null;
  customer_submitted_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type MeasurementSource = "consult" | "customer_link" | "remeasure" | "owner_edit";
export const SOURCE_LABEL: Record<MeasurementSource, string> = {
  consult: "상담 입력",
  customer_link: "보호자 링크",
  remeasure: "보호자 재측정",
  owner_edit: "대표님 수정",
};

export type Measurement = {
  id: string;
  order_id: string;
  weight_kg: number;
  neck_cm: number;
  chest_cm: number;
  back_cm: number;
  extra: Record<string, unknown>;
  source: MeasurementSource;
  photos: string[];
  edited_from_id: string | null;
  is_final: boolean;
  created_by: string | null;
  created_at: string;
};

export type Validation = {
  id: string;
  measurement_id: string;
  grade: Grade;
  details: ValidationResult;
  suggested: Partial<Record<"neck" | "chest" | "back", number>>;
  llm_message: string | null;
  customer_message: string | null;
  decision: "accept" | "edit" | "ignore" | "proceed" | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
};

export type OrderEvent = { id: string; order_id: string; kind: string; message: string; actor: string | null; created_at: string };

export type Fitting = {
  id: string;
  order_id: string;
  result: "pass" | "minor_fix" | "remake" | null;
  fix_parts: { part: string; amount_cm?: number; note?: string }[];
  photos: string[];
  returned: boolean;
  return_reason: "size" | "other" | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
};
export const FIT_LABEL = { pass: "수정 없이 통과", minor_fix: "부분 수정", remake: "재제작" } as const;

export type PatternRow = {
  id: string;
  order_id: string;
  measurement_id: string | null;
  rule_version_id: string | null;
  computed: Record<string, number>;
  params: Record<string, string>;
  seams: Record<string, number>;
  printed_at: string | null;
  created_at: string;
};

export type MeasureGuide = {
  id: string;
  part_key: string;
  title: string;
  description: string;
  mistakes: string[];
  image_path: string | null;
  video_url: string | null;
  sort_order: number;
  is_active: boolean;
};

export type RuleVersion = {
  id: string;
  version: number;
  rules: import("./sizing").RuleSet;
  pattern_params: import("./pattern").PatternParams;
  is_active: boolean;
  note: string | null;
  created_by: string | null;
  created_at: string;
};

export type AdjustVersion = {
  id: string | null; // null = DB 미적용(마이그레이션 전) 기본 규칙
  version: number;
  rules: import("./adjust").AdjustRuleSet;
  is_active: boolean;
  note: string | null;
  created_by: string | null;
  created_at: string;
};

export type Fabric = {
  id: string;
  name: string;
  stretch_type: import("./adjust").StretchType | null;
  stretch_x: number | null; // 가로 신축률 %
  stretch_y: number | null;
  thickness: string | null;
  color_desc: string | null;
  pattern_desc: string | null;
  swatch: string | null;
  is_active: boolean;
  needs_review: boolean;
  note: string | null;
};
