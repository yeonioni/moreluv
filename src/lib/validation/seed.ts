// 테스트·개발용 시드 견종 데이터. 부록 C(발표자료 2p, 7kg 기준) 값을 중심으로
// 체중 4~10kg 에 걸쳐 체중^(1/3) 스케일 + ±4% 노이즈로 생성 (결정적 난수 → 매번 동일).
// ⚠ 실제 자사몰 데이터(Q6)가 들어오면 source='seed' 행은 삭제한다.
import type { Sample } from ".";

export const SEED_BREEDS = [
  { name_ko: "푸들", name_en: "Poodle", body_type: "표준", default_coat: "long", base: { neck: 30, chest: 42, back: 37 } },
  { name_ko: "불독", name_en: "Bulldog", body_type: "단두·통가슴", default_coat: "short", base: { neck: 37, chest: 58, back: 30 } },
  { name_ko: "닥스훈트", name_en: "Dachshund", body_type: "장허리", default_coat: "short", base: { neck: 28, chest: 42, back: 45 } },
  { name_ko: "포메라니안", name_en: "Pomeranian", body_type: "단구·이중모", default_coat: "double", base: { neck: 30, chest: 52, back: 25 } },
] as const;

function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export function seedSamples(base: { neck: number; chest: number; back: number }, n = 14, seed = 7): Sample[] {
  const rnd = prng(seed);
  const noise = () => 1 + (rnd() - 0.5) * 0.08;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return Array.from({ length: n }, (_, i) => {
    const w = r1(4 + (6 * i) / (n - 1));
    const k = Math.cbrt(w / 7);
    return { weightKg: w, neck: r1(base.neck * k * noise()), chest: r1(base.chest * k * noise()), back: r1(base.back * k * noise()) };
  });
}
