// 1-3 가상 피팅 (MVP) — 프롬프트 조립 (순수 함수). 결과 이미지는 치수·패턴 계산에 절대 쓰지 않는다.
import type { Design } from "./pattern";
import type { Coat } from "./validation";

/** OpenAI 공식 문서(이미지 생성 가이드·모델 페이지) 기준 편집 권장 모델 — 2026-12 확인. 환경변수 OPENAI_IMAGE_MODEL 로 바꿀 수 있다 */
export const DEFAULT_IMAGE_MODEL = "gpt-image-2.5-sunburst";

export const FIT_DESIGNS: Design[] = ["tshirt", "semicrop", "crop"];

/** 디자인 → 옷 형태 설명 */
export const DESIGN_DESC: Record<Design, string> = {
  tshirt: "a short-sleeved dog t-shirt that covers the back from the neck to just before the tail, with a round neckline and short sleeves over the front legs",
  semicrop: "a semi-cropped dog t-shirt that covers about three quarters of the back, ending above the waist, with a round neckline and short sleeves",
  crop: "a cropped dog t-shirt that covers only the chest and upper back (about two thirds of the back length), with a round neckline and short sleeves",
  allinone: "a dog all-in-one jumpsuit that covers the body and upper legs",
};

const COAT_DESC: Record<Coat, string> = {
  short: "short, smooth coat — the garment sits close to the body",
  long: "long, fluffy coat — some fur naturally peeks out around the neckline, sleeves and hem, and the garment looks slightly lifted by the fur volume",
  double: "dense double coat — the garment looks gently puffed by the thick undercoat, with fur visible around the neckline and sleeves",
};

const STRETCH_DESC: Record<string, string> = {
  stretch: "soft stretchy knit that follows the body",
  low: "light knit with a little stretch",
  none: "crisp woven fabric that keeps its shape and does not cling",
};

export type FitInput = {
  design: Design;
  fabric: { name: string; colorDesc: string | null; patternDesc: string | null; stretchType: string | null; thickness: string | null } | null;
  breed: string | null;
  coat: Coat | null;
};

/** 서버에서만 호출하는 이미지 편집 프롬프트. 입력값은 정해진 설명문으로만 바꿔 넣는다 (자유 입력 없음) */
export function buildFitPrompt(x: FitInput): string {
  const f = x.fabric;
  const fabric = f
    ? [f.colorDesc && `color: ${f.colorDesc}`, f.patternDesc && `pattern/texture: ${f.patternDesc}`, f.stretchType && STRETCH_DESC[f.stretchType], f.thickness && `thickness: ${f.thickness}`]
        .filter(Boolean)
        .join("; ")
    : "color: soft pastel pink, plain cotton jersey";
  return [
    `Edit this photo so that the dog is wearing ${DESIGN_DESC[x.design]}.`,
    `Fabric — ${fabric}. Korean fabric names may appear in these notes; render the described color and texture, not text.`,
    `Fur rendering: ${x.breed ? `this is a ${x.breed}, ` : ""}${x.coat ? COAT_DESC[x.coat] : "keep the dog's natural fur look"}.`,
    "IMPORTANT: Do not change the dog itself — keep the exact same face, eyes, expression, fur color and markings, body shape, pose, camera angle, background and lighting. Only add the garment.",
    "The garment must fit naturally on the dog's body with realistic folds and seams, no logos, no text, no extra accessories.",
    "Photorealistic, same resolution and framing as the original photo.",
  ].join("\n");
}

/** 캐시 키 재료 — 같은 사진·디자인·원단·견종·모질·모델이면 다시 생성하지 않는다 */
export function cacheMaterial(photoHash: string, x: FitInput, fabricId: string | null, model: string) {
  return JSON.stringify([photoHash, x.design, fabricId, x.breed, x.coat, model]);
}

export const FIT_DISCLAIMER = "AI가 만든 예시 이미지로 실제 핏·색과 다를 수 있습니다";
export const FIT_PHOTO_GUIDE = [
  "강아지 전신이 다 나오게 (옆모습 또는 정면)",
  "네 발로 선 자세, 밝은 곳에서",
  "옷을 입지 않은 사진이 가장 잘 나와요",
];
