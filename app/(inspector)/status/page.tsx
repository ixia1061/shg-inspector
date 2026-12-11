import { ChevronRight, QrCode } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatBuildingLabel } from "@/lib/utils/location";
import { createClient } from "@/lib/supabase/server";

interface BuildingSummary {
  id: string;
  label: string;
  total: number;
  inspected: number;
  pending: number;
  expired: number;
  due30: number;
  due90: number;
}

/** 카드를 눌러 들어오는 보기. 건물별 개수만 보여주고, 건물을 누르면 그 건물의 해당 목록(탭)이 열린다. */
type View = "all" | "done" | "pending" | "lifecycle";
const VIEWS: View[] = ["all", "done", "pending", "lifecycle"];

const VIEW_HINT: Record<View, string> = {
  all: "건물별 소화기 수입니다. 건물을 누르면 전체 소화기 목록을 볼 수 있습니다.",
  done: "건물별 이번달 점검 완료 수입니다. 건물을 누르면 점검한 소화기 목록을 볼 수 있습니다.",
  pending: "건물별 이번달 미점검 수입니다. 건물을 누르면 점검할 소화기 목록을 볼 수 있습니다.",
  lifecycle:
    "내용연수가 만료됐거나 90일 이내로 남은 소화기가 있는 건물입니다. 건물을 누르면 해당 소화기 목록을 볼 수 있습니다.",
};

const VIEW_EMPTY: Record<View, string> = {
  all: "등록된 소화기가 없습니다.",
  done: "이번달 점검한 소화기가 아직 없습니다.",
  pending: "이번달 미점검 소화기가 없습니다. 🎉",
  lifecycle: "교체가 필요한 소화기가 없습니다.",
};

export default async function InspectorStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view: viewParam } = await searchParams;
  const view = VIEWS.find((v) => v === viewParam) ?? null;
  const supabase = await createClient();

  // RLS가 담당 사업장 데이터만 반환하므로 별도 필터가 필요 없다.
  const { data: extinguishers } = await supabase
    .from("v_extinguisher_overview")
    .select("*")
    .eq("status", "active");

  const rows = extinguishers ?? [];
  const doneTotal = rows.filter((r) => r.inspected_this_month).length;
  const notInspectedTotal = rows.length - doneTotal;
  const lifecycleAlerts = rows.filter((r) =>
    ["due_90", "due_30", "expired"].includes(r.lifecycle_status)
  ).length;

  // 건물별 요약 (차량 소화기도 소속 건물에 포함)
  const byBuilding = new Map<string, BuildingSummary>();
  for (const r of rows) {
    const key = String(r.building_id);
    let entry = byBuilding.get(key);
    if (!entry) {
      entry = {
        id: key,
        label: formatBuildingLabel(r),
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
  const allBuildings = [...byBuilding.values()].sort((a, b) =>
    a.label.localeCompare(b.label, "ko", { numeric: true })
  );

  // 선택한 보기에 해당하는 소화기가 있는 건물만 남긴다.
  const countOf = (b: BuildingSummary): number =>
    view === "done"
      ? b.inspected
      : view === "pending"
        ? b.pending
        : view === "lifecycle"
          ? b.expired + b.due30 + b.due90
          : b.total;
  const buildings = view ? allBuildings.filter((b) => countOf(b) > 0) : allBuildings;

  // 같은 카드를 다시 누르면 전체 건물 목록으로 돌아온다.
  const toggle = (target: View) => (view === target ? "/status" : `/status?view=${target}`);

  const summaryCards = [
    { label: "총 소화기", value: rows.length, target: "all" as const },
    { label: "이번달 점검", value: doneTotal, target: "done" as const },
    {
      label: "이번달 미점검",
      value: notInspectedTotal,
      tone: "warning" as const,
      target: "pending" as const,
    },
    {
      label: "교체 필요",
      value: lifecycleAlerts,
      tone: "destructive" as const,
      target: "lifecycle" as const,
    },
  ];

  return (
    <div className="flex flex-1 flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">점검 현황</h1>
        <Button nativeButton={false} render={<Link href="/scan" />}>
          <QrCode className="size-4" /> QR 스캔
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {summaryCards.map(({ label, value, tone, target }) => (
          <Link key={label} href={toggle(target)}>
            <Card className={view === target ? "ring-primary ring-2" : undefined}>
              <CardContent className="p-3">
                <p className="text-muted-foreground text-xs">{label} ›</p>
                <p
                  className={`text-2xl font-bold ${
                    tone === "warning"
                      ? "text-amber-600 dark:text-amber-400"
                      : tone === "destructive"
                        ? "text-destructive"
                        : ""
                  }`}
                >
                  {value}
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-muted-foreground text-xs">
          {view
            ? `${VIEW_HINT[view]} 카드를 다시 누르면 전체 건물 목록으로 돌아갑니다.`
            : "건물을 누르면 소화기별 상세를 볼 수 있습니다."}
        </p>
        {buildings.map((b) => (
          <Link
            key={b.id}
            href={view ? `/status/${b.id}?tab=${view}` : `/status/${b.id}`}
            className="hover:bg-accent flex items-center justify-between gap-2 rounded-lg border p-3"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{b.label}</p>
              <p className="text-muted-foreground text-xs">총 {b.total}대</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {view === "lifecycle" ? (
                <div className="text-destructive text-right text-xs font-medium">
                  {b.expired > 0 && <p>만료 {b.expired}</p>}
                  {b.due30 > 0 && <p>30일내 {b.due30}</p>}
                  {b.due90 > 0 && <p>90일내 {b.due90}</p>}
                </div>
              ) : view ? (
                <p
                  className={`text-sm font-semibold ${
                    view === "pending"
                      ? "text-amber-600 dark:text-amber-400"
                      : view === "done"
                        ? "text-green-600 dark:text-green-400"
                        : ""
                  }`}
                >
                  {countOf(b)}대
                </p>
              ) : (
                <>
                  {b.expired + b.due30 + b.due90 > 0 && (
                    <div className="text-destructive text-right text-xs font-medium">
                      {b.expired > 0 && <p>만료 {b.expired}</p>}
                      {b.due30 > 0 && <p>30일내 {b.due30}</p>}
                      {b.due90 > 0 && <p>90일내 {b.due90}</p>}
                    </div>
                  )}
                  <div className="text-right text-xs">
                    <p className="text-green-600 dark:text-green-400">점검완료 {b.inspected}</p>
                    <p
                      className={
                        b.pending > 0
                          ? "font-semibold text-amber-600 dark:text-amber-400"
                          : "text-muted-foreground"
                      }
                    >
                      미점검 {b.pending}
                    </p>
                  </div>
                </>
              )}
              <ChevronRight className="text-muted-foreground size-4" />
            </div>
          </Link>
        ))}
        {buildings.length === 0 && (
          <p className="text-muted-foreground py-8 text-center text-sm">
            {view ? VIEW_EMPTY[view] : "등록된 소화기가 없습니다."}
          </p>
        )}
      </div>
    </div>
  );
}
