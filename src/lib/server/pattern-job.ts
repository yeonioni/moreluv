import "server-only";
import { readFile } from "fs/promises";
import { join } from "path";
import { buildBlock, layoutSheet, toSVG, type PatternJob, type Design } from "../pattern";
import { adjustContextOf, finalMeasurement, getAdjustVersion, getOrderFull, getRuleVersion, getSeams, recordPrinted, type OrderFull } from "./repo";
import { renderPdf, type PdfFormat } from "../pdf";

/** 주문 → 패턴 작업 정의 (주문 생성 당시 공식 버전 사용) */
export async function jobForOrder(o: OrderFull, override: { design?: Design } = {}) {
  const m = finalMeasurement(o);
  if (!m) throw new Error(`${o.order_no}: 실측값이 없습니다.`);
  const [rule, seams, adjust] = await Promise.all([getRuleVersion(o.rule_version_id), getSeams(), getAdjustVersion(o.adjust_version_id ?? null)]);
  const job: PatternJob = {
    body: { N: Number(m.neck_cm), C: Number(m.chest_cm), B: Number(m.back_cm) },
    design: override.design ?? o.design,
    foreleg: o.pet.foreleg_type,
    meta: { orderNo: o.order_no, petName: o.pet.name, breed: o.pet.breed?.name_ko ?? o.pet.breed_text ?? undefined },
    seams,
    ruleset: rule.rules,
    params: rule.pattern_params,
    adjust: { set: adjust.rules, ctx: adjustContextOf(o, o.fabric ?? null) },
  };
  return { job, measurement: m, rule, adjust };
}

let fontCache: Uint8Array | null = null;
async function font() {
  fontCache ??= new Uint8Array(await readFile(join(process.cwd(), "src/lib/pdf/fonts/Pretendard-Regular.ttf")));
  return fontCache;
}

/** 여러 주문을 한 PDF 로. record=true 면 출력 기록(상태·패턴 스냅샷) 남김 */
export async function ordersPdf(ids: string[], format: PdfFormat, actor: string, opts: { record?: boolean; rollWidthMm?: number } = {}) {
  const orders = (await Promise.all(ids.map(getOrderFull))).filter((o): o is OrderFull => !!o);
  if (!orders.length) throw new Error("주문을 찾을 수 없습니다.");
  const built = await Promise.all(orders.map((o) => jobForOrder(o)));
  const blocks = built.map((b) => buildBlock(b.job));
  const sheet = layoutSheet(blocks);
  const title = orders.length === 1 ? `${orders[0].order_no} ${orders[0].pet.name}` : `일괄 출력 ${orders.length}건`;
  const bytes = await renderPdf(sheet, { format, fontBytes: await font(), title, rollWidthMm: opts.rollWidthMm });
  if (opts.record !== false) {
    for (let i = 0; i < orders.length; i++) {
      const single = layoutSheet([blocks[i]]);
      await recordPrinted(
        orders[i].id,
        {
          measurementId: built[i].measurement.id,
          ruleVersionId: built[i].rule.id,
          adjustVersionId: built[i].adjust.id,
          computed: blocks[i].computed,
          computedBefore: blocks[i].adjust.before,
          adjust: blocks[i].adjust.applied,
          params: built[i].rule.pattern_params as unknown as Record<string, string>,
          seams: blocks[i].seams,
          svg: toSVG(single.prims, single.width, single.height),
        },
        actor,
        format,
      );
    }
  }
  return { bytes, title };
}
