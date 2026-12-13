import { InspectorStatusClient, type BuildingSummary } from "@/components/inspector/InspectorStatusClient";
import { formatBuildingLabel } from "@/lib/utils/location";
import { createClient } from "@/lib/supabase/server";

type View = "all" | "done" | "pending" | "lifecycle";
const VIEWS: View[] = ["all", "done", "pending", "lifecycle"];

export default async function InspectorStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view: viewParam } = await searchParams;
  const view = VIEWS.find((v) => v === viewParam) ?? null;
  const supabase = await createClient();

  // RLS가 담당 사업장 데이터만 반환하므로 별도 필터가 필요 없다.
  const [{ data: extinguishers }, { data: sites }] = await Promise.all([
    supabase.from("v_extinguisher_overview").select("*").eq("status", "active"),
    supabase.from("sites").select("*").order("name"),
  ]);

  // 건물별 요약 (차량 소화기도 소속 건물에 포함)
  const byBuilding = new Map<string, BuildingSummary>();
  for (const r of extinguishers ?? []) {
    const key = String(r.building_id);
    let entry = byBuilding.get(key);
    if (!entry) {
      entry = {
        id: key,
        siteId: r.site_id,
        label: formatBuildingLabel(r),
        shortLabel: `${r.building_no}동${r.building_name ? ` (${r.building_name})` : ""}`,
        total: 0,
        inspected: 0,
        pending: 0,
        expired: 0,
        due30: 0,
        due90: 0,
      };
      byBuilding.set(key, entry);
    }
    entry.total += 1;
    if (r.inspected_this_month) entry.inspected += 1;
    else entry.pending += 1;
    if (r.lifecycle_status === "expired") entry.expired += 1;
    else if (r.lifecycle_status === "due_30") entry.due30 += 1;
    else if (r.lifecycle_status === "due_90") entry.due90 += 1;
  }
  // 건물 번호를 숫자로 인식해 정렬(10동이 2동보다 앞서는 문제 방지)
  const buildings = [...byBuilding.values()].sort((a, b) =>
    a.label.localeCompare(b.label, "ko", { numeric: true })
  );

  // 소화기가 있는 사업장만, 많은 순서대로(첫 번째가 처음 선택되는 사업장)
  const countBySite = new Map<string, number>();
  for (const b of buildings) countBySite.set(b.siteId, (countBySite.get(b.siteId) ?? 0) + b.total);
  const mySites = (sites ?? [])
    .filter((site) => countBySite.has(site.id))
    .sort((a, b) => (countBySite.get(b.id) ?? 0) - (countBySite.get(a.id) ?? 0));

  return <InspectorStatusClient sites={mySites} buildings={buildings} view={view} />;
}
