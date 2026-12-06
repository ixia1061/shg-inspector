import { QrBulkPrint } from "@/components/admin/QrBulkPrint";
import { createClient } from "@/lib/supabase/server";

// QR은 관리번호로 실시간 생성되므로, 목록만 항상 최신이면 QR도 최신이다.
// 소화기 등록/관리번호 변경이 바로 반영되도록 항상 최신 데이터를 서버에서 조회한다.
export const dynamic = "force-dynamic";

export default async function LabelsPage() {
  const supabase = await createClient();

  const [{ data: extinguishers }, { data: sites }, { data: parts }, { data: reprint }] = await Promise.all([
    supabase.from("v_extinguisher_list").select("*"),
    supabase.from("sites").select("*").order("name"),
    supabase.from("management_parts").select("*").order("order_index").order("code"),
    // 재출력 필요 표시는 목록 뷰에 없는 컬럼이라 테이블에서 표시된 것만 따로 읽는다.
    supabase
      .from("extinguishers")
      .select("id, label_reprint_reason, label_reprint_flagged_at")
      .not("label_reprint_reason", "is", null),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">QR Code 관리</h1>
        <p className="text-muted-foreground text-sm">
          필요한 소화기를 검색·선택해 QR 라벨을 한 번에 인쇄합니다. 관리번호가 바뀌었거나 라벨이 훼손된 소화기는 &quot;재출력 필요&quot; 탭에서 확인하세요.
        </p>
      </div>

      <QrBulkPrint
        extinguishers={extinguishers ?? []}
        sites={sites ?? []}
        parts={parts ?? []}
        reprint={(reprint ?? []).flatMap((r) =>
          r.label_reprint_reason
            ? [{ id: r.id, reason: r.label_reprint_reason, flaggedAt: r.label_reprint_flagged_at }]
            : []
        )}
      />
    </div>
  );
}
