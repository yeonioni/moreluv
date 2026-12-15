import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { PART_LABEL, type Coat, type ValidationResult } from "../validation";

// 원칙 (PRD F2): 숫자 판정은 통계 로직이 이미 끝냈다. LLM 은 그 결과를 사람이 읽을 문장으로만 바꾼다.
// ANTHROPIC_API_KEY 가 없거나 호출이 실패하면 템플릿 문구로 대체 → 기능은 항상 동작.

const MODEL = "claude-opus-5-5";

let client: Anthropic | null = null;
function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  client ??= new Anthropic();
  return client;
}

const GUIDE: Record<string, string> = {
  neck: "목줄이 닿는 위치, 목의 가장 아래쪽(어깨와 만나는 곳)을 한 바퀴",
  chest: "앞다리 바로 뒤, 가슴에서 가장 굵은 곳을 한 바퀴",
  back: "목 뒤 뼈(목둘레 잰 위치)부터 꼬리가 시작되는 곳까지 등을 따라",
};

function remeasureParts(r: ValidationResult): string[] {
  const s = new Set<string>(Object.keys(r.suggested));
  r.parts.filter((p) => p.grade === "remeasure").forEach((p) => s.add(p.part));
  return [...s];
}

/** 의심 원인별로 보호자에게 덧붙일 한 줄 */
const FIX_TIP: Partial<Record<string, string>> = {
  neck_head: "귀 밑(머리 쪽)이 아니라 목줄이 닿는 목 아래쪽에서 재 주세요.",
  neck_low: "어깨 아래(가슴 쪽)로 내려가지 않게, 목줄이 닿는 위치에서 재 주세요.",
  chest_waist: "배(허리) 쪽이 아니라 앞다리 바로 뒤 가장 굵은 곳에서 재 주세요.",
  chest_loose: "줄자가 느슨하지 않게, 손가락 1개 여유만 두고 재 주세요.",
  back_tail: "꼬리 끝이 아니라 꼬리가 시작되는 곳까지만 재 주세요.",
  back_short: "목 뒤 뼈부터 꼬리가 시작되는 곳까지 끝까지 재 주세요.",
  fur: "털을 손으로 눌러 몸에 붙인 상태로 재 주세요.",
};

/** API 없이 쓰는 템플릿 문구 */
export function templateMessages(r: ValidationResult, ctx: { petName: string }) {
  const findings = r.findings ?? [];
  const staff =
    r.grade === "ok"
      ? `모든 항목이 ${r.basis === "breed" ? `같은 견종 데이터 ${r.sampleCount}건` : "사이즈표·공통 비율"} 기준 정상 범위입니다.`
      : findings.length
        ? findings.map((f) => `${f.part === "weight" ? "체중" : PART_LABEL[f.part]}: ${f.title} (${f.evidence})${f.suggested != null ? ` → 추천 ${f.suggested}cm` : ""}.`).join(" ")
        : r.reasons.join(" ");
  const parts = remeasureParts(r);
  const customer =
    r.grade === "ok" || !parts.length
      ? null
      : [
          `안녕하세요, 몰럽입니다 🐾 ${ctx.petName}의 치수를 확인해 보니 ${parts.map((p) => PART_LABEL[p as "neck"]).join("·")}를 한 번만 더 재 주시면 더 꼭 맞게 만들어 드릴 수 있어요.`,
          ...parts.map((p) => {
            const tip = FIX_TIP[findings.find((f) => f.part === p)?.kind ?? ""];
            return `• ${PART_LABEL[p as "neck"]}: ${GUIDE[p]} 재 주세요.${tip ? ` ${tip}` : ""}`;
          }),
          "네 발로 똑바로 선 자세에서, 줄자는 손가락 1개 들어갈 정도로 재 주세요. 감사합니다!",
        ].join("\n");
  return { staff, customer };
}

export async function explainValidation(
  r: ValidationResult,
  ctx: { petName: string; breed: string; coat: Coat | null },
): Promise<{ staff: string | null; customer: string | null }> {
  const fallback = templateMessages(r, ctx);
  const c = getClient();
  if (!c || r.grade === "ok") return fallback;

  const facts = {
    반려견: ctx.petName,
    견종: ctx.breed,
    모질: ctx.coat,
    판정: r.grade,
    기준: r.basis === "breed" ? `같은 견종 데이터 ${r.sampleCount}건` : "견종 데이터 부족 → 사이즈표·공통 비율",
    항목: r.parts.map((p) => ({ 부위: PART_LABEL[p.part], 입력: p.raw, 평균: p.mean?.toFixed(1) ?? null, z: p.z?.toFixed(1) ?? null, 판정: p.grade })),
    비율: r.ratios.map((x) => ({ 항목: x.label, 값: x.value.toFixed(2), 범위: `${x.min.toFixed(2)}~${x.max.toFixed(2)}`, 판정: x.grade })),
    사이즈정합성: r.sizeCheck,
    사유: r.reasons,
    의심원인: (r.findings ?? []).map((f) => ({ 부위: f.part === "weight" ? "체중" : PART_LABEL[f.part], 원인: f.title, 근거: f.evidence, 추천값: f.suggested ?? null })),
    성별기준: r.sexBasis === "same" ? "같은 성별끼리 비교" : r.sexBasis === "all" ? `같은 성별 데이터 부족(${r.sexSampleCount ?? 0}건) — 전체 기준` : null,
    보정추천값: r.suggested,
    재측정부위: remeasureParts(r).map((p) => PART_LABEL[p as "neck"]),
  };

  try {
    const res = await c.beta.messages.create(
      {
        model: MODEL,
        max_tokens: 2000,
        output_config: {
          effort: "low",
          format: {
            type: "json_schema",
            schema: {
              type: "object",
              properties: { staff: { type: "string" }, customer: { type: "string" } },
              required: ["staff", "customer"],
              additionalProperties: false,
            },
          },
        },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system:
          "당신은 반려견 맞춤 의류 브랜드 '몰럽'의 치수 검증 도우미입니다. 판정과 숫자는 이미 통계 로직이 확정했습니다. 숫자를 새로 추정하거나 판정을 바꾸지 말고, 주어진 사실만으로 문장을 쓰세요.\n" +
          "- staff: 작업자(대표님)용 설명 2~3문장. '의심원인'에 적힌 원인과 근거를 그대로 짚고(새 원인을 지어내지 말 것), 보정 추천값이 있으면 언급.\n" +
          "- customer: 보호자에게 카카오톡으로 보낼 짧고 친절한 재측정 안내. 재측정할 부위만, 각 부위의 정확한 측정 위치와 '의심원인'에 맞는 요령(예: 털을 눌러 재기, 목 아래쪽에서 재기)을 한 줄씩. 보호자를 탓하지 말 것. 판정이 '주의'뿐이고 재측정 부위가 없으면 빈 문자열.\n" +
          `측정 위치 기준: 목둘레=${GUIDE.neck}, 가슴둘레=${GUIDE.chest}, 등길이=${GUIDE.back}. 공통: 네 발로 선 자세, 줄자는 손가락 1개 여유.`,
        messages: [{ role: "user", content: JSON.stringify(facts) }],
      },
      { timeout: 30_000 },
    );
    if (res.stop_reason === "refusal") return fallback;
    const text = res.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") return fallback;
    const j = JSON.parse(text.text) as { staff: string; customer: string };
    return { staff: j.staff || fallback.staff, customer: j.customer || fallback.customer };
  } catch (e) {
    if (e instanceof Anthropic.APIError) console.error(`[llm] Claude API ${e.status}: ${e.message}`);
    else console.error("[llm]", e);
    return fallback;
  }
}

/** 보호자에게 보낼 측정 링크 안내 문구 (카톡 복사용) — 고정 템플릿 */
export function linkMessage(petName: string, url: string, days: number) {
  return [
    `안녕하세요, 몰럽입니다 🐾`,
    `${petName}에게 꼭 맞는 옷을 만들기 위해 치수 측정을 부탁드려요.`,
    `아래 링크에서 그림 가이드를 보면서 목둘레·가슴둘레·등길이를 차례로 입력해 주시면 됩니다. (약 5분)`,
    url,
    `줄자(없으면 끈+자)를 준비해 주세요. 링크는 ${days}일 동안 유효합니다.`,
  ].join("\n");
}
