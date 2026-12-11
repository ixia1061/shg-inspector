import { ChevronRight, QrCode } from "lucide-react";
import Link from "next/link";

import { ExtinguisherStatusRow } from "@/components/inspector/ExtinguisherStatusRow";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { shortRowLocation } from "@/lib/utils/floorGroup";
import { formatBuildingLabel } from "@/lib/utils/location";
import { sortByAssetCode, sortByLifecycleUrgency } from "@/lib/utils/sort";
import { createClient } from "@/lib/supabase/server";
import type { ExtinguisherOverview } from "@/types/domain";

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

type View = "done" | "lifecycle";

const LIFECYCLE_ALERT = ["due_90", "due_30", "expired"];

/** 건물 헤더 아래 행에는 층 + 설치위치(차량은 번호판·부서)만 남긴다. */
function rowLocation(row: ExtinguisherOverview): string {
  const head = row.location_type === "VEHICLE" ? "차량" : (row.floor_name ?? "");
  return [head, shortRowLocation(row)].filter(Boolean).join(" · ");
}

export default async function InspectorStatusPage({
  searchParams,
}: {
  // view=done: "이번달 점검" 카드, view=lifecycle: "교체 필요" 카드를 눌러 들어온 소화기 목록 보기
  searchParams: Promise<{ view?: string }>;
}) {
  const { view: viewParam } = await searchParams;
  const view: View | null = viewParam === "done" || viewParam === "lifecycle" ? viewParam : null;
  const supabase = await createClient();

  // RLS가 담당 사업장 데이터만 반환하므로 별도 필터가 필요 없다.
  const { data: extinguishers } = await supabase
    .from("v_extinguisher_overview")
    .select("*")
    .eq("status", "active");

  const rows = extinguishers ?? [];
  const doneRows = rows.filter((r) => r.inspected_this_month);
  const notInspectedTotal = rows.length - doneRows.length;
  const lifecycleRows = rows.filter((r) => LIFECYCLE_ALERT.includes(r.lifecycle_status));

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
  const buildings = [...byBuilding.values()].sort((a, b) =>
    a.label.localeCompare(b.label, "ko", { numeric: true })
  );

  // 소화기 목록 보기: 건물별로 묶고, 교체 필요는 급한 상태(만료→30일→90일) 먼저, 점검은 관리번호 순.
  const listRows = view === "done" ? doneRows : view === "lifecycle" ? lifecycleRows : [];
  const sortedList =
    view === "lifecycle" ? sortByLifecycleUrgency(listRows) : sortByAssetCode(listRows);
  const listByBuilding = buildings
    .map((b) => ({
      building: b,
      rows: sortedList.filter((r) => String(r.building_id) === b.id),
    }))
    .filter((g) => g.rows.length > 0);

  // 같은 카드를 다시 누르면 전체 건물 목록으로 돌아온다.
  const toggle = (target: View) => (view === target ? "/status" : `/status?view=${target}`);

  const summaryCards = [
    { label: "총 소화기", value: rows.length },
    {
      label: "이번달 점검",
      value: doneRows.length,
      href: toggle("done"),
      active: view === "done",
    },
    { label: "이번달 미점검", value: notInspectedTotal, tone: "warning" as const },
    {
      label: "교체 필요",
      value: lifecycleRows.length,
      tone: "destructive" as const,
      href: toggle("lifecycle"),
      active: view === "lifecycle",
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
        {summaryCards.map(({ label, value, tone, href, active }) => {
          const card = (
            <Card className={active ? "ring-primary ring-2" : undefined}>
              <CardContent className="p-3">
                <p className="text-muted-foreground text-xs">
                  {label}
                  {href ? " ›" : ""}
                </p>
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
          );
          return href ? (
            <Link key={label} href={href}>
              {card}
            </Link>
          ) : (
            <div key={label}>{card}</div>
          );
        })}
      </div>

      {view ? (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-xs">
            {view === "done"
              ? "이번달 점검을 마친 소화기입니다. 카드를 다시 누르면 건물 목록으로 돌아갑니다."
              : "내용연수가 만료됐거나 90일 이내로 남은 소화기입니다. 카드를 다시 누르면 건물 목록으로 돌아갑니다."}
          </p>
          {listByBuilding.map(({ building, rows: list }) => (
            <section key={building.id}>
              <Link
                href={`/status/${building.id}`}
                className="bg-muted/60 flex items-center justify-between rounded-md px-2 py-1.5"
              >
                <span className="truncate text-sm font-semibold">{building.label}</span>
                <span className="text-muted-foreground shrink-0 text-xs">{list.length}대</span>
              </Link>
              {list.map((row) => (
                <ExtinguisherStatusRow
                  key={row.id}
                  row={row}
                  allowDirect={false}
                  locationText={rowLocation(row)}
                />
              ))}
            </section>
          ))}
          {listByBuilding.length === 0 && (
            <p className="text-muted-foreground py-8 text-center text-sm">
              {view === "done"
                ? "이번달 점검한 소화기가 아직 없습니다."
                : "교체가 필요한 소화기가 없습니다."}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-xs">건물을 누르면 소화기별 상세를 볼 수 있습니다.</p>
          {buildings.map((b) => (
            <Link
              key={b.id}
              href={`/status/${b.id}`}
              className="hover:bg-accent flex items-center justify-between gap-2 rounded-lg border p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{b.label}</p>
                <p className="text-muted-foreground text-xs">총 {b.total}대</p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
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
                <ChevronRight className="text-muted-foreground size-4" />
              </div>
            </Link>
          ))}
          {buildings.length === 0 && (
            <p className="text-muted-foreground py-8 text-center text-sm">등록된 소화기가 없습니다.</p>
          )}
        </div>
      )}
    </div>
  );
}
