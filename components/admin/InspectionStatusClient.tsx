"use client";

import { useMemo, useState } from "react";

import { ActionRequiredList } from "@/components/admin/ActionRequiredList";
import { InspectionRateChart } from "@/components/admin/InspectionRateChart";
import { LedgerDownloadButton } from "@/components/admin/LedgerDownloadButton";
import { ResolvedActionList } from "@/components/admin/ResolvedActionList";
import { UninspectedList } from "@/components/admin/UninspectedList";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { isActionNeeded, isActionResolved, isMonthDone, isNormalDone } from "@/lib/utils/inspection";
import { sortByAssetCode } from "@/lib/utils/sort";
import type { ExtinguisherOverview, InspectionRateRow, Site } from "@/types/domain";

/**
 * 점검현황 전체를 사업장 선택으로 구동한다. 사업장 버튼을 누르면
 * 건물별 점검률·이번달 미점검·점검완료 목록·관리대장 다운로드가 모두 그 사업장으로 한정된다.
 */
const TABS = ["month", "action", "resolved", "done"];
const ALL_BUILDINGS = "all";

export function InspectionStatusClient({
  extinguishers,
  sites,
  initialSiteId,
  initialTab,
}: {
  extinguishers: ExtinguisherOverview[];
  sites: Site[];
  /** 대시보드 카드에서 넘어온 사업장. 담당 범위 밖이거나 "전체"면 무시하고 첫 사업장을 쓴다. */
  initialSiteId?: string;
  /** 대시보드 카드에서 넘어온 탭 */
  initialTab?: string;
}) {
  // 다른 기기에서 점검한 결과가 라우터 캐시에 가려지지 않도록 열려 있는 동안 최신으로 유지한다.
  useAutoRefresh();

  const [siteId, setSiteId] = useState(
    sites.some((s) => s.id === initialSiteId) ? initialSiteId! : (sites[0]?.id ?? "")
  );
  const [buildingId, setBuildingId] = useState(ALL_BUILDINGS);
  // 자동 갱신으로 목록 배열이 새로 와도 보던 페이지를 유지하고, 사업장·건물을 바꿀 때만 1페이지로 복귀한다.
  const listKey = `${siteId}|${buildingId}`;
  const defaultTab = initialTab && TABS.includes(initialTab) ? initialTab : "month";

  const siteRows = useMemo(
    () => extinguishers.filter((e) => e.site_id === siteId),
    [extinguishers, siteId],
  );

  // 건물별 이번달 점검률 (건물번호 순)
  const rateRows: InspectionRateRow[] = useMemo(() => {
    const map = new Map<
      string,
      { group_id: string; group_name: string; building_no: number; total: number; inspected: number }
    >();
    for (const e of siteRows) {
      const key = String(e.building_id);
      let g = map.get(key);
      if (!g) {
        g = {
          group_id: key,
          group_name: `${e.building_no}동 ${e.building_name ?? ""}`.trim(),
          building_no: e.building_no ?? 0,
          total: 0,
          inspected: 0,
        };
        map.set(key, g);
      }
      g.total++;
      // 조치필요(이상+미조치)는 미완료로 집계 → 완료만 카운트
      if (isMonthDone(e)) g.inspected++;
    }
    return [...map.values()]
      .sort((a, b) => a.building_no - b.building_no)
      .map((g) => ({
        group_id: g.group_id,
        group_name: g.group_name,
        total: g.total,
        inspected: g.inspected,
        rate: g.total ? Math.round((1000 * g.inspected) / g.total) / 10 : 0,
      }));
  }, [siteRows]);

  // 건물 필터는 목록 4탭에만 적용(점검률 차트는 사업장 전체 비교용이라 그대로)
  const buildingItems = useMemo(
    () => [
      { value: ALL_BUILDINGS, label: "전체 건물" },
      ...rateRows.map((r) => ({ value: r.group_id, label: r.group_name })),
    ],
    [rateRows],
  );
  const listRows = useMemo(
    () =>
      buildingId === ALL_BUILDINGS
        ? siteRows
        : siteRows.filter((e) => String(e.building_id) === buildingId),
    [siteRows, buildingId],
  );

  const notMonth = useMemo(
    () => sortByAssetCode(listRows.filter((r) => !r.inspected_this_month)),
    [listRows],
  );
  const actionNeeded = useMemo(
    () => sortByAssetCode(listRows.filter((r) => isActionNeeded(r))),
    [listRows],
  );
  const actionResolved = useMemo(
    () => sortByAssetCode(listRows.filter((r) => isActionResolved(r))),
    [listRows],
  );
  // 점검완료 탭은 "정상 점검완료"만(조치완료는 별도 탭). 점검률(isMonthDone)은 둘 다 완료로 집계.
  const doneMonth = useMemo(
    () => sortByAssetCode(listRows.filter((r) => isNormalDone(r))),
    [listRows],
  );

  const selectedSite = sites.find((s) => s.id === siteId);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {sites.map((s) => (
            <Button
              key={s.id}
              variant={s.id === siteId ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setSiteId(s.id);
                setBuildingId(ALL_BUILDINGS); // 건물은 사업장마다 다르므로 초기화
              }}
            >
              {s.name}
            </Button>
          ))}
        </div>
        {selectedSite ? <LedgerDownloadButton site={selectedSite} /> : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>건물별 이번달 점검률</CardTitle>
        </CardHeader>
        <CardContent>
          <InspectionRateChart rows={rateRows} />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Select
          items={buildingItems}
          value={buildingId}
          onValueChange={(v) => setBuildingId(v ?? ALL_BUILDINGS)}
        >
          <SelectTrigger className="w-56">
            <SelectValue placeholder="건물" />
          </SelectTrigger>
          <SelectContent>
            {buildingItems.map((b) => (
              <SelectItem key={b.value} value={b.value}>
                {b.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-muted-foreground text-sm">아래 목록에 적용됩니다</span>
      </div>

      <Tabs defaultValue={defaultTab}>
        <TabsList>
          <TabsTrigger value="month">이번달 미점검 ({notMonth.length})</TabsTrigger>
          <TabsTrigger value="action">조치필요 ({actionNeeded.length})</TabsTrigger>
          <TabsTrigger value="resolved">조치완료 ({actionResolved.length})</TabsTrigger>
          <TabsTrigger value="done">점검완료 ({doneMonth.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="month">
          <UninspectedList rows={notMonth} resetKey={listKey} />
        </TabsContent>
        <TabsContent value="action">
          {/* 다른 탭과 달리 이번달로 자르지 않는다 — 미조치가 달이 바뀌며 사라지면 안 된다. */}
          <p className="text-muted-foreground mb-2 text-sm">
            조치를 마칠 때까지 남습니다(지난달에 난 이상도 포함). 이번달에 아직 점검하지 않은
            소화기라면 <b>이번달 미점검</b> 목록에도 함께 나옵니다.
          </p>
          <ActionRequiredList rows={actionNeeded} resetKey={listKey} />
        </TabsContent>
        <TabsContent value="resolved">
          <ResolvedActionList rows={actionResolved} resetKey={listKey} />
        </TabsContent>
        <TabsContent value="done">
          <UninspectedList
            rows={doneMonth}
            emptyMessage="이번달 정상 점검완료된 소화기가 없습니다."
            resetKey={listKey}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
