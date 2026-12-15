// 티셔츠 등판·배판 파라메트릭 정의 — PRD 부록 B 제도 순서.
// 좌표: 원점 = 기본 사각형 왼쪽 위, x 오른쪽 +, y 아래 +, cm.
// 왼쪽 세로선(x=0) = 등 중심선(골), 오른쪽 세로선(x=AN) = 배 중심선(골).
import { evaluate, parse } from "../sizing/expr";
import type { Computed } from "../sizing";
import { pt, type Pt, type Seg } from "./geom";

/** 제도에서 그림만으로 확정 안 된 값 (Q14) — 관리자 화면에서 수정 가능. 값은 수식(룰 키 참조 가능) */
export type PatternParams = {
  h1: string; // 등판 어깨 박스 높이
  h2: string; // 배판 어깨 박스 높이
  h3: string; // 배판 어깨 아래로 이동
  hem_end: string; // 밑단 곡선이 바닥선과 만나는 x
  hem_mid_y: string; // 밑단 곡선이 등판/배판 구분선을 지나는 y
  belly_touch_y: string; // 배판 진동선이 앞가슴폭 보조선에 닿는 y
};

// 기본값: 대표님 제도 그림 15·16번을 S 사이즈로 실측해 맞춘 값 (docs/drafting_ref)
export const DEFAULT_PATTERN_PARAMS: PatternParams = {
  h1: "back_neck_pt", // 그림상 2.76 ≈ AJ 2.75
  h2: "back_neck_pt", // 그림상 2.76 ≈ AJ 2.75
  h3: "shoulder_down", // 그림상 1.81 — 등판 어깨선과 길이를 맞추기 위해 AG 사용
  hem_end: "2", // 그림상 2.07
  hem_mid_y: "B * 0.6", // 그림상 14.4 (구분선 위 표시점)
  belly_touch_y: "armhole_depth * 0.37", // 그림상 1.77
};

export const PARAM_LABEL: Record<keyof PatternParams, string> = {
  h1: "h₁ 등판 어깨 박스 높이",
  h2: "h₂ 배판 어깨 박스 높이",
  h3: "h₃ 배판 어깨 아래로 이동",
  hem_end: "밑단 곡선 끝점 (바닥선 x)",
  hem_mid_y: "밑단 곡선이 구분선을 지나는 높이",
  belly_touch_y: "배판 진동선이 앞가슴폭선에 닿는 높이",
};

export type ForelegType = "narrow" | "wide" | null | undefined;

export type EdgeKind = "neck" | "shoulder" | "armhole" | "side" | "hem" | "fold";
export const EDGE_LABEL: Record<EdgeKind, string> = {
  neck: "목둘레",
  shoulder: "어깨",
  armhole: "진동(암홀)",
  side: "옆선·배판 연결",
  hem: "밑단",
  fold: "골선",
};

export type Edge = { kind: EdgeKind; segs: Seg[] };
export type PieceDef = {
  key: "back" | "belly";
  name: string;
  cut: string; // 재단 매수 표기
  start: Pt;
  edges: Edge[]; // 닫힌 외곽선 (완성선)
  grain: [Pt, Pt]; // 식서 방향
  notches: Pt[]; // 맞춤점
  labelAt: Pt;
  labelScale?: number;
};

export type DraftGuide = { from: Pt; to: Pt; label?: string };

export type TshirtDraft = {
  pieces: PieceDef[];
  guides: DraftGuide[]; // 제도 보조선 (미리보기 '제도 보기'용)
  dims: Record<string, number>; // 사용한 치수
};

export function resolveParams(computed: Computed, params: PatternParams = DEFAULT_PATTERN_PARAMS) {
  const out = {} as Record<keyof PatternParams, number>;
  for (const k of Object.keys(DEFAULT_PATTERN_PARAMS) as (keyof PatternParams)[]) {
    out[k] = evaluate(parse(params[k] ?? DEFAULT_PATTERN_PARAMS[k]), { vars: computed, tables: {} });
  }
  return out;
}

export function draftTshirt(
  c: Computed,
  opts: { params?: PatternParams; foreleg?: ForelegType; length?: "full" | "semicrop" | "crop" } = {},
): TshirtDraft {
  const p = resolveParams(c, opts.params);
  const AN = c.body_base;
  // 등판폭: 앞다리 체형이 지정되면 AQ/AR, 아니면 제도 그림대로 AN − AU
  // (AQ=0.7·AN, AR=0.63·AN, AN−AU=0.667·AN — 구분선 위치의 체형별 변형으로 해석. 대표님 확인 필요)
  const backW =
    opts.foreleg === "narrow" ? c.back_w_narrow : opts.foreleg === "wide" ? c.back_w_wide : AN - c.belly_back_ratio;
  const D =
    opts.length === "semicrop" ? c.semicrop : opts.length === "crop" ? c.crop : c.B;
  const { shoulder_right: AF, shoulder_down: AG, back_neck_w: AH, belly_neck_w: AI } = c;
  const AL = c.front_chest_w;
  const AM = c.front_chest_top;
  const AP = c.armhole_depth;
  const AS = c.belly_hem_end;
  const AT = c.back_end;
  // 크롭류는 길이를 줄인 만큼 밑단 곡선 기준점도 비율 유지
  const lenK = D / c.B;
  const hemMidY = Math.max(AS + 0.5, p.hem_mid_y * lenK);

  // ── 공통 점 ──
  const U = pt(backW, AP); // 겨드랑이점
  const sideLow = pt(backW, AS); // 배판 옆선 아래 끝
  const bellyHem = pt(AN, AS); // 배판 밑단 끝점 (배 중심)

  // ── 등판 ──
  const BN = pt(AH, -p.h1); // 등판 어깨 목점
  const BS = pt(AH + AF, -p.h1 + AG); // 등판 어깨 끝
  const hb = U.y - BS.y; // 등판 진동 높이
  const hemEnd = pt(p.hem_end, D);
  const hemMid = pt(backW, hemMidY);
  // 밑단 곡선의 중간점 접선: 시작~끝 방향
  const tDir = { x: hemEnd.x - bellyHem.x, y: hemEnd.y - bellyHem.y };
  const tl = Math.hypot(tDir.x, tDir.y);
  const tu = { x: tDir.x / tl, y: tDir.y / tl };
  const k1 = Math.hypot(hemMid.x - bellyHem.x, hemMid.y - bellyHem.y) * 0.4;
  const k2 = Math.hypot(hemEnd.x - hemMid.x, hemEnd.y - hemMid.y) * 0.4;

  const back: PieceDef = {
    key: "back",
    name: "등판",
    cut: "등판 ×1 (골)",
    start: pt(0, 0),
    edges: [
      { kind: "neck", segs: [{ kind: "cubic", c1: pt(AH * 0.5, 0), c2: pt(AH * 0.85, -p.h1 * 0.5), to: BN }] },
      { kind: "shoulder", segs: [{ kind: "line", to: BS }] },
      {
        kind: "armhole",
        segs: [{ kind: "cubic", c1: pt(BS.x - 0.23 * hb, BS.y + 0.33 * hb), c2: pt(U.x - 0.43 * hb, U.y), to: U }],
      },
      { kind: "side", segs: [{ kind: "line", to: sideLow }, { kind: "line", to: bellyHem }] },
      {
        kind: "hem",
        segs: [
          {
            kind: "cubic",
            c1: pt(bellyHem.x - k1 * 0.9, bellyHem.y + k1 * 0.1),
            c2: pt(hemMid.x - tu.x * k1, hemMid.y - tu.y * k1),
            to: hemMid,
          },
          {
            kind: "cubic",
            c1: pt(hemMid.x + tu.x * k2, hemMid.y + tu.y * k2),
            c2: pt(hemEnd.x + k2 * 1.1, D),
            to: hemEnd,
          },
          { kind: "line", to: pt(0, D) },
        ],
      },
      { kind: "fold", segs: [{ kind: "line", to: pt(0, 0) }] },
    ],
    grain: [pt(AH * 0.6, AP + 1.5), pt(AH * 0.6, D - 3)],
    notches: [U, sideLow],
    labelAt: pt(AH * 0.6 + 1, AP + (D - AP) * 0.35),
  };

  // ── 배판 ──
  const FN = pt(AN, -AM); // 배 중심 목점
  const FNk = pt(AN - AI, -AM - p.h2); // 배판 어깨 목점
  const FS = pt(AN - AI - AF, -AM - p.h2 + p.h3); // 배판 어깨 끝
  const T = pt(AN - AL, p.belly_touch_y); // 앞가슴폭 보조선 접점
  const dx = T.x - FS.x;
  const dy = T.y - FS.y;

  const belly: PieceDef = {
    key: "belly",
    name: "배판",
    cut: "배판 ×1 (골)",
    start: FN,
    edges: [
      { kind: "fold", segs: [{ kind: "line", to: bellyHem }] },
      // 밑단(=등판 옆선 아래와 연결)
      { kind: "side", segs: [{ kind: "line", to: sideLow }, { kind: "line", to: U }] },
      {
        kind: "armhole",
        segs: [
          { kind: "cubic", c1: pt(U.x + 0.55 * (T.x - U.x), U.y), c2: pt(T.x, T.y + 0.55 * (U.y - T.y)), to: T },
          { kind: "cubic", c1: pt(T.x, T.y - 0.4 * dy), c2: pt(FS.x + 0.4 * dx, FS.y + 0.35 * dy), to: FS },
        ],
      },
      { kind: "shoulder", segs: [{ kind: "line", to: FNk }] },
      { kind: "neck", segs: [{ kind: "cubic", c1: pt(FNk.x + 0.05 * AI, FNk.y + 0.55 * p.h2), c2: pt(AN - 0.55 * AI, -AM), to: FN }] },
    ],
    // 배판은 진동 위쪽이 좁은 띠라 식서는 위쪽 띠에, 라벨은 아래 사각형 영역에
    grain: [pt(AN - AL * 0.55, -AM + 1), pt(AN - AL * 0.55, AS - 0.8)],
    notches: [U, sideLow],
    labelAt: pt(backW + 0.4, AP + 0.9),
    labelScale: Math.min(0.8, (AS - AP) / 6),
  };

  const guides: DraftGuide[] = [
    { from: pt(0, 0), to: pt(AN, 0) },
    { from: pt(0, D), to: pt(AN, D), label: "AN 기본몸판" },
    { from: pt(AN, -AM), to: pt(AN, D) },
    { from: pt(backW, 0), to: pt(backW, D), label: "구분선" },
    { from: pt(0, AP), to: pt(AN, AP), label: "AP 진동깊이" },
    { from: pt(AH, 0), to: pt(AH, -p.h1) },
    { from: pt(AH, -p.h1), to: pt(AH + AF, -p.h1) },
    { from: pt(AH + AF, -p.h1), to: BS },
    { from: pt(AN - AI, -AM), to: FNk },
    { from: FNk, to: pt(AN - AI - AF, -AM - p.h2) },
    { from: pt(AN - AI - AF, -AM - p.h2), to: FS },
    { from: pt(AN - AI, -AM), to: pt(AN, -AM) },
    { from: pt(AN - AL, -AM), to: pt(AN - AL, AP), label: "AL" },
    { from: bellyHem, to: pt(AT * lenK, D), label: "AT" },
  ];

  return {
    pieces: [back, belly],
    guides,
    dims: { AN, D, backW, AF, AG, AH, AI, AL, AM, AP, AS, AT, ...p },
  };
}
