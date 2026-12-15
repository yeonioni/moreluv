import type { Metadata } from "next";
import { customerView } from "@/lib/server/customer";
import type { CustomerView } from "./shared";
import { Wizard } from "./Wizard";
import { Shell, StatusScreen } from "./Screens";
import { FitPreview } from "./FitPreview";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "우리 아이 치수 재기", robots: { index: false, follow: false } };

// S11 보호자용 측정 마법사 (모바일 우선, 로그인 없음)
export default async function MeasurePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let view: CustomerView | null = null;
  try {
    view = await customerView(token);
  } catch (e) {
    console.error("[m] 링크 조회 실패", e);
  }
  if (!view) {
    return (
      <Shell>
        <StatusScreen icon="alert" title="잠시 문제가 생겼어요" desc="잠시 후 다시 열어 주세요. 계속 안 되면 몰럽으로 문의해 주세요." />
      </Shell>
    );
  }
  if (view.kind === "invalid") {
    return (
      <Shell>
        <StatusScreen icon="alert" title="링크를 찾을 수 없어요" desc="받으신 링크 주소가 정확한지 확인해 주세요. 문제가 계속되면 몰럽으로 문의해 주세요." />
      </Shell>
    );
  }
  if (view.kind === "expired") {
    return (
      <Shell>
        <StatusScreen icon="clock" title="링크 사용 기간이 지났어요" desc={`${view.petName}의 치수 입력 링크가 만료되었어요. 몰럽에 새 링크를 요청해 주세요.`} />
      </Shell>
    );
  }
  if (view.kind === "closed") {
    return (
      <Shell>
        <StatusScreen
          icon="heart"
          title={view.submittedAt ? "치수를 잘 받았어요" : "이 링크는 더 이상 입력할 수 없어요"}
          desc={view.submittedAt ? `${view.petName}의 옷 제작이 진행 중이에요. 궁금한 점은 몰럽으로 문의해 주세요.` : "주문 상태가 바뀌어 입력이 닫혔어요. 몰럽으로 문의해 주세요."}
          photo={!!view.submittedAt}
        >
          {view.fitting?.enabled && (
            <div className="mt-6">
              <FitPreview endpoint={`/api/m/${encodeURIComponent(token)}/fit`} fabrics={view.fitting.fabrics} left={view.fitting.left} petName={view.petName} />
            </div>
          )}
        </StatusScreen>
      </Shell>
    );
  }
  return (
    <Shell>
      <Wizard token={token} view={view} />
    </Shell>
  );
}
