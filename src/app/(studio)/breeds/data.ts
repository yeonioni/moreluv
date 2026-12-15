import "server-only";
import { selectAll } from "@/lib/server/supabase";
import { breedStats, DEFAULT_CONFIG, type Sample, type ValidationConfig } from "@/lib/validation";
import type { Breed, BreedMeasurement } from "@/lib/types";

export type BMRow = Pick<BreedMeasurement, "id" | "breed_id" | "weight_kg" | "sex" | "coat" | "neck_cm" | "chest_cm" | "back_cm" | "source" | "order_id" | "created_at">;

export const SOURCE_KO: Record<BreedMeasurement["source"], string> = { consult: "상담", fitting: "피팅 완료", external: "외부", seed: "개발용 시드" };

export const toSample = (r: Pick<BMRow, "weight_kg" | "neck_cm" | "chest_cm" | "back_cm">): Sample => ({
  weightKg: Number(r.weight_kg),
  neck: Number(r.neck_cm),
  chest: Number(r.chest_cm),
  back: Number(r.back_cm),
});

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export type BreedSummary = {
  breed: Breed;
  total: number;
  bySource: Partial<Record<BreedMeasurement["source"], number>>;
  refWeight: number | null;
  stats: ReturnType<typeof breedStats> | null;
};

export function summarizeBreed(breed: Breed, rows: BMRow[], refWeight: number | null, cfg: ValidationConfig = DEFAULT_CONFIG): BreedSummary {
  const samples = rows.map(toSample);
  const w = refWeight ?? median(samples.map((s) => s.weightKg));
  const bySource: BreedSummary["bySource"] = {};
  rows.forEach((r) => (bySource[r.source] = (bySource[r.source] ?? 0) + 1));
  return { breed, total: rows.length, bySource, refWeight: w, stats: w ? breedStats(samples, w, cfg) : null };
}

export async function loadAllBreedRows(): Promise<BMRow[]> {
  return selectAll<BMRow>(
    "mlv_breed_measurements",
    "id, breed_id, weight_kg, sex, coat, neck_cm, chest_cm, back_cm, source, order_id, created_at",
    "견종 데이터 조회",
  );
}

export const fmtStat = (s: { mean: number; sd: number } | null) => (s ? `${s.mean.toFixed(1)} ± ${s.sd.toFixed(1)}` : "–");
export const fmtRange = (r: [number, number] | null) => (r ? `${r[0].toFixed(2)}~${r[1].toFixed(2)}` : "–");
