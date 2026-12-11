"use client";

import { useMemo, useState } from "react";

import { ActionRequiredList } from "@/components/admin/ActionRequiredList";
import { InspectionRateChart } from "@/components/admin/InspectionRateChart";
import { LedgerDownloadButton } from "@/components/admin/LedgerDownloadButton";
import { ResolvedActionList } from "@/components/admin/ResolvedActionList";
import { UninspectedList } from "@/components/admin/UninspectedList";
import { ALL_SITES, SiteFilterButtons } from "@/components/admin/SiteFilterButtons";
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
const ALL_PARTS = "all";

export function InspectionStatusClient({
  extinguishers,
  sites,
  initialSiteId,
  initialTab,
}: {
  extinguishers: ExtinguisherOverview[];
  sites: Site[];
  /** 대시보드 카드에서 넘어온 사업장(`all`이면 전체). 담당 범위 밖이면 무시하고 첫 사업장을 쓴다. */
  initialSiteId?: string;
  /** 대시보드 카드에서 넘어온 탭 */
  initialTab?: string;
}) {
  // 다른 기기에서 점검한 결과가 라우터 캐시에 가려지지 않도록 열려 있는 동안 최신으로 유지한다.
  useAutoRefresh();

  const [siteId, setSiteId] = useState(
    initialSiteId === ALL_SITES && sites.length > 1
      ? ALL_SITES
      : sites.some((s) => s.id === initialSiteId)
        ? initialSiteId!
        : (sites[0]?.id ?? "")
  );
  const isAll = siteId === ALL_SITES;
  const [buildingId, setBuildingId] = useState(ALL_BUILDINGS);
  const [partId, setPartId] = useState(ALL_PARTS);
  // 점검률 차트를 건물별/관리파트별로 전환(관리파트가 여럿인 사업장용)
  const [chartBy, setChartBy] = useState<"building" | "part">("building");
  // 자동 갱신으로 목록 배열이 새로 와도 보던 페이지를 유지하고, 사업장·건물·파트를 바꿀 때만 1페이지로 복귀한다.
  const listKey = `${siteId}|${buildingId}|${partId}`;
  const defaultTab = initialTab && TABS.includes(initialTab) ? initialTab : "month";

  // 전체: 담당 사업장 전부(범위는 RLS가 이미 한정)
  const siteRows = useMemo(
    () => (isAll ? extinguishers : extinguishers.filter((e) => e.site_id === siteId)),
    [extinguishers, siteId, isAll],
  );

  // 건물별 이번달 점검률 (건물번호 순)
  const rateRows: InspectionRateRow[] = useMemo(() => {
    const siteIndex = new Map(sites.map((s, i) => [s.id, i]));
    const map = new Map<
      string,
      {
        group_id: string;
        group_name: string;
        site_index: number;
        building_no: number;
        total: number;
        inspected: number;
      }
    >();
    for (const e of siteRows) {
      const key = String(e.building_id);
      let g = map.get(key);
      if (!g) {
        // 건물명이 사업장끼리 겹치므로(관리동 등) 전체 보기에서는 사업장명을 앞에 붙인다.
        const base = `${e.building_no}동 ${e.building_name ?? ""}`.trim();
        g = {
          group_id: key,
          group_name: isAll ? `${e.site_name} · ${base}` : base,
          site_index: siteIndex.get(e.site_id) ?? 0,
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
      .sort((a, b) => a.site_index - b.site_index || a.building_no - b.building_no)
      .map((g) => ({
        group_id: g.group_id,
        group_name: g.group_name,
        total: g.total,
        inspected: g.inspected,
        rate: g.total ? Math.round((1000 * g.inspected) / g.total) / 10 : 0,
      }));
  }, [siteRows, sites, isAll]);

  // 관리파트별 이번달 점검률 (사업장 표시 순서 → 파트 코드 순)
  const partRateRows: InspectionRateRow[] = useMemo(() => {
    const siteIndex = new Map(sites.map((s, i) => [s.id, i]));
    const map = new Map<
      string,
      { group_id: string; group_name: string; site_index: number; code: string; total: number; inspected: number }
    >();
    for (const e of siteRows) {
      let g = map.get(e.part_id);
      if (!g) {
        // 이름과 코드가 다르면 관리번호 앞자리(코드)를 함께 보여준다. 전체 보기에서는 사업장명도 붙인다.
        const base = e.part_name === e.part_code ? e.part_name : `${e.part_name} (${e.part_code})`;
        g = {
          group_id: e.part_id,
          group_name: isAll ? `${e.site_name} · ${base}` : base,
          site_index: siteIndex.get(e.site_id) ?? 0,
          code: e.part_code,
          total: 0,
          inspected: 0,
        };
        map.set(e.part_id, g);
      }
      g.total++;
      if (isMonthDone(e)) g.inspected++;
    }
    return [...map.values()]
      .sort((a, b) => a.site_index - b.site_index || a.code.localeCompare(b.code, "ko"))
      .map((g) => ({
        group_id: g.group_id,
        group_name: g.group_name,
        total: g.total,
        inspected: g.inspected,
        rate: g.total ? Math.round((1000 * g.inspected) / g.total) / 10 : 0,
      }));
  }, [siteRows, sites, isAll]);
  const hasMultiParts = partRateRows.length > 1;
  // 파트가 하나뿐인 사업장에서는 파트별 보기를 숨기고 건물별로 고정한다.
  const effectiveChartBy = hasMultiParts ? chartBy : "building";

  // 건물·파트 필터는 목록 4탭에만 적용(점검률 차트는 비교용이라 그대로)
  const partItems = useMemo(
    () => [
      { value: ALL_PARTS, label: "전체 관리파트" },
      ...partRateRows.map((r) => ({ value: r.group_id, label: r.group_name })),
    ],
    [partRateRows],
  );
  const effectivePartId = partItems.some((p) => p.value === partId) ? partId : ALL_PARTS;

  // 건물 선택지는 고른 관리파트의 소화기가 실제로 있는 건물만 보인다.
  const buildingItems = useMemo(() => {
    const inPart =
      effectivePartId === ALL_PARTS
        ? null
        : new Set(siteRows.filter((e) => e.part_id === effectivePartId).map((e) => String(e.building_id)));
    return [
      { value: ALL_BUILDINGS, label: "전체 건물" },
      ...rateRows
        .filter((r) => !inPart || inPart.has(r.group_id))
        .map((r) => ({ value: r.group_id, label: r.group_name })),
    ];
  }, [rateRows, siteRows, effectivePartId]);
  const effectiveBuildingId = buildingItems.some((b) => b.value === buildingId) ? buildingId : ALL_BUILDINGS;

  const listRows = useMemo(
    () =>
      siteRows.filter(
        (e) =>
          (effectivePartId === ALL_PARTS || e.part_id === effectivePartId) &&
          (effectiveBuildingId === ALL_BUILDINGS || String(e.building_id) === effectiveBuildingId),
      ),
    [siteRows, effectivePartId, effectiveBuildingId],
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
        <SiteFilterButtons
          sites={sites}
          value={siteId}
          onChange={(id) => {
            setSiteId(id);
            setBuildingId(ALL_BUILDINGS); // 건물·관리파트는 사업장마다 다르므로 초기화
            setPartId(ALL_PARTS);
          }}
        />
        {/* 관리대장은 사업장 단위 파일이라, 전체 보기에서는 사업장마다 받는 버튼을 둔다 */}
        <div className="flex flex-wrap gap-2">
          {isAll
            ? sites.map((s) => <LedgerDownloadButton key={s.id} site={s} />)
            : selectedSite
              ? <LedgerDownloadButton site={selectedSite} />
              : null}
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>{effectiveChartBy === "part" ? "관리파트별" : "건물별"} 이번달 점검률</CardTitle>
          {hasMultiParts && (
            <div className="flex gap-1">
              <Button
                size="sm"
                variant={effectiveChartBy === "building" ? "default" : "outline"}
                onClick={() => setChartBy("building")}
              >
                건물별
              </Button>
              <Button
                size="sm"
                variant={effectiveChartBy === "part" ? "default" : "outline"}
                onClick={() => setChartBy("part")}
              >
                관리파트별
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent>
          <InspectionRateChart rows={effectiveChartBy === "part" ? partRateRows : rateRows} />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        {hasMultiParts && (
          <Select items={partItems} value={effectivePartId} onValueChange={(v) => setPartId(v ?? ALL_PARTS)}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder="관리파트" />
            </SelectTrigger>
            <SelectContent>
              {partItems.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select
          items={buildingItems}
          value={effectiveBuildingId}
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
          <ActionRequiredList rows={actionNeeded} resetKey={listKey} showSite={isAll} />
        </TabsContent>
        <TabsContent value="resolved">
          <ResolvedActionList rows={actionResolved} resetKey={listKey} showSite={isAll} />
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
