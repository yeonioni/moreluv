import ExcelJS from "exceljs";
import { getStaff } from "@/lib/server/session";
import { TEMPLATE_HEADERS } from "@/app/(studio)/breeds/excel";

export const dynamic = "force-dynamic";

/** 견종 실측 일괄 업로드용 엑셀 템플릿 */
export async function GET() {
  if (!(await getStaff())) return new Response("로그인이 필요합니다.", { status: 401 });
  const wb = new ExcelJS.Workbook();
  wb.creator = "more luv 패턴 스튜디오";

  const ws = wb.addWorksheet("실측 데이터");
  ws.addRow(TEMPLATE_HEADERS);
  ws.addRow(["말티즈", 3.2, "암", "장모", 22.5, 36, 27, "상담"]);
  ws.addRow(["푸들", 5.8, "수", "장모", 27, 41, 33, "피팅"]);
  ws.columns.forEach((c, i) => (c.width = i === 0 ? 16 : 12));
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF6E9EE" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];

  const help = wb.addWorksheet("작성 안내");
  [
    ["열", "설명"],
    ["견종", "한글명 권장 (DB에 없으면 업로드 시 자동 추가)"],
    ["체중(kg)", "kg 숫자. g 로 적으려면 머리글을 '체중(g)' 로"],
    ["성별", "수/암 (비워도 됨)"],
    ["모질", "단모/장모/이중모 (비워도 됨)"],
    ["목둘레(cm)", "목 가장 아래쪽 한 바퀴. mm 로 적으려면 머리글을 '목둘레(mm)' 로"],
    ["가슴둘레(cm)", "앞다리 바로 뒤 가장 굵은 곳"],
    ["등길이(cm)", "목 뒤 뼈 ~ 꼬리 시작점"],
    ["출처", "상담/피팅/외부 (비우면 상담)"],
    ["", "예시 2행은 지우고 작성하세요. 열 순서는 바꿔도 됩니다."],
  ].forEach((r) => help.addRow(r));
  help.getRow(1).font = { bold: true };
  help.getColumn(1).width = 16;
  help.getColumn(2).width = 70;

  const buf = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="breed_template.xlsx"; filename*=UTF-8''${encodeURIComponent("견종실측_업로드템플릿.xlsx")}`,
      "Cache-Control": "no-store",
    },
  });
}
