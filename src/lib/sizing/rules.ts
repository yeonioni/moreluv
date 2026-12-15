// 사이즈 공식 룰 테이블 (PRD 부록 A, 엑셀 size_table.xlsx 시트 1).
// DB mlv_size_rules.rules(jsonb)에 이 형식 그대로 저장되며, 주문은 생성 당시 버전을 기록한다.
// 입력 변수: N=목둘레, C=가슴둘레, B=등길이 (cm)

export type SizeRule = {
  key: string;
  label: string;
  col?: string; // 엑셀 열 (제도 그림의 기호와 동일)
  expr: string;
  note?: string;
  group?: "tshirt" | "allinone" | "common" | "draft";
};

export type RuleSet = {
  rules: SizeRule[];
  tables: Record<string, [number, number][]>;
};

export type SizeRow = { size: string; N: number; C: number; B: number; weight: [number, number] };

// 기성 사이즈표 (검증 테스트 기준값). weight 는 [이상, 미만] kg.
export const SIZE_CHART: SizeRow[] = [
  { size: "S", N: 22, C: 33, B: 24, weight: [0, 3] },
  { size: "M", N: 24, C: 36, B: 28, weight: [3, 4] },
  { size: "L", N: 26, C: 42, B: 30, weight: [4, 5.5] },
  { size: "XL", N: 28, C: 46, B: 34, weight: [5.5, 7] },
  { size: "2XL", N: 30, C: 50, B: 37, weight: [7, 8.5] },
  { size: "3XL", N: 34, C: 56, B: 40, weight: [8.5, 12] },
  { size: "4XL", N: 38, C: 62, B: 45, weight: [12, 15] },
  { size: "5XL", N: 42, C: 70, B: 52, weight: [15, 20] },
];

export const DEFAULT_RULESET: RuleSet = {
  tables: {
    // 목표 어깨선: 엑셀은 사이즈별 고정값(S 3.5 → 5XL 7). 맞춤 치수는 가슴둘레로 보간 (Q10 확인 전 임시)
    shoulder_by_chest: [
      [33, 3.5],
      [36, 4],
      [42, 4.5],
      [46, 5],
      [50, 5.5],
      [56, 6],
      [62, 6.5],
      [70, 7],
    ],
  },
  rules: [
    { key: "tshirt_back", label: "티셔츠 등길이", col: "E", expr: "B * 0.8", group: "tshirt" },
    { key: "allinone_back", label: "올인원 등길이", col: "F", expr: "B * 1.06", note: "엑셀 머리글은 ×1.05, 실제 셀 수식은 ×1.06", group: "allinone" },
    { key: "sleeve_basic", label: "기본 소매길이", col: "G", expr: "tshirt_back * 0.25", group: "tshirt" },
    { key: "sleeve_short", label: "반소매길이", col: "H", expr: "tshirt_back * 0.15", group: "tshirt" },
    { key: "tail_crotch", label: "꼬리~사타구니점 (엉덩이 진동)", col: "I", expr: "C / 3 + 1", group: "allinone" },
    { key: "hindleg_armhole", label: "바깥쪽 뒷다리 진동 (허벅지 진동)", col: "J", expr: "C * 0.135 + 0.6", group: "allinone" },
    { key: "waist_rough", label: "야매 허리둘레", col: "K", expr: "B - 2", group: "allinone" },
    { key: "waist", label: "허리둘레", col: "L", expr: "C * 0.8", group: "allinone" },
    { key: "allinone_box_w", label: "올인원 가로박스", col: "M", expr: "waist / 2", group: "allinone" },
    { key: "neck_to_waist", label: "목~허리 위치", col: "N", expr: "B * 0.7", group: "allinone" },
    { key: "waist_to_tail", label: "허리~꼬리 세로박스 (등밑길이)", col: "O", expr: "B * 0.3", group: "allinone" },
    { key: "tail_box_w", label: "꼬리 가로진동 (작은박스 가로)", col: "P", expr: "waist / 7 + 1", group: "allinone" },
    { key: "hip_len", label: "엉덩이 길이", col: "Q", expr: "waist_to_tail * 2", group: "allinone" },
    { key: "small_box_h", label: "작은 세로박스", col: "R", expr: "hip_len / 3.5", group: "allinone" },
    { key: "thigh", label: "허벅지통", col: "S", expr: "C * 0.45 + 2", group: "allinone" },
    { key: "pants_len", label: "바지길이", col: "V", expr: "B * 0.25", group: "allinone" },
    { key: "thigh_seam", label: "허벅지 시접", col: "W", expr: "3", group: "allinone" },
    { key: "hip_leg", label: "엉덩이쪽 다리", col: "X", expr: "2", group: "allinone" },
    { key: "allinone_belly", label: "올인원 배길이", col: "Y", expr: "B * 0.6", group: "allinone" },
    {
      key: "tshirt_belly",
      label: "티셔츠 배길이",
      col: "Z",
      expr: "tshirt_back * 0.6",
      note: "엑셀 표기는 등길이×0.6이나 실제 값은 티셔츠 등길이×0.6",
      group: "tshirt",
    },
    { key: "semicrop", label: "세미크롭", col: "AC", expr: "B * 0.75", group: "common" },
    { key: "crop", label: "크롭", col: "AD", expr: "B * 0.65", group: "common" },
    {
      key: "shoulder_target",
      label: "목표 어깨선",
      col: "AE",
      expr: "lookup(shoulder_by_chest, C)",
      note: "사이즈별 고정값을 가슴둘레로 보간 (Q10)",
      group: "draft",
    },
    { key: "shoulder_right", label: "어깨 오른쪽 이동", col: "AF", expr: "shoulder_target * 0.8", group: "draft" },
    {
      key: "shoulder_down",
      label: "어깨 아래로 이동",
      col: "AG",
      expr: "shoulder_target * 0.54",
      note: "엑셀 표기는 ×0.6, 실제 값은 ×0.54",
      group: "draft",
    },
    { key: "back_neck_w", label: "등판 목너비", col: "AH", expr: "N / 4 + 1", group: "draft" },
    { key: "belly_neck_w", label: "배판 목너비", col: "AI", expr: "N / 4 - 1", group: "draft" },
    { key: "back_neck_pt", label: "등 목점", col: "AJ", expr: "N / 8", note: "엑셀 표기는 N/8−1, 실제 값은 N/8", group: "draft" },
    { key: "belly_neck_pt", label: "배 목점", col: "AK", expr: "N / 12", group: "draft" },
    { key: "front_chest_w", label: "앞가슴폭", col: "AL", expr: "N / 8 - 0.5", note: "엑셀 표기는 '배판목점', 실제 값은 N/8−0.5", group: "draft" },
    { key: "front_chest_top", label: "앞가슴 상단", col: "AM", expr: "B * 0.23", group: "draft" },
    { key: "body_base", label: "기본 몸판", col: "AN", expr: "(C + 1) / 2", group: "draft" },
    { key: "belly_neck_rise", label: "배판 목올림", col: "AO", expr: "B * 0.23", group: "draft" },
    { key: "armhole_depth", label: "진동 깊이", col: "AP", expr: "B / 5", group: "draft" },
    { key: "back_w_narrow", label: "등판폭 (앞다리 좁은 체형)", col: "AQ", expr: "body_base * 0.7", group: "draft" },
    { key: "back_w_wide", label: "등판폭 (앞다리 넓은 체형)", col: "AR", expr: "body_base * 0.63", group: "draft" },
    { key: "belly_hem_end", label: "배판 밑단 끝점", col: "AS", expr: "B * 0.4", group: "draft" },
    { key: "back_end", label: "등판 끝점", col: "AT", expr: "C / 6", group: "draft" },
    { key: "belly_back_ratio", label: "배판/등판", col: "AU", expr: "body_base / 3", group: "draft" },
  ],
};
