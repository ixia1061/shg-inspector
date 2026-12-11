"use client";

import { useMemo, useState } from "react";

import { LifecycleList } from "@/components/admin/LifecycleList";
import { ALL_SITES, SiteFilterButtons } from "@/components/admin/SiteFilterButtons";
import type { ExtinguisherOverview, Site } from "@/types/domain";

/**
 * 내용연수 관리 — 점검현황·수량현황과 동일하게 상단 사업장 버튼으로 전환한다.
 * 버튼 순서는 관리자 개인 설정(내 계정 → 사업장 표시 순서)을 따르며, 서버에서 이미 정렬해 넘긴다.
 */
export function LifecycleClient({
  extinguishers,
  sites,
  initialSiteId,
}: {
  extinguishers: ExtinguisherOverview[];
  sites: Site[];
  /** 대시보드 카드에서 넘어온 사업장(`all`이면 전체). 담당 범위 밖이면 무시하고 첫 사업장을 쓴다. */
  initialSiteId?: string;
}) {
  const [siteId, setSiteId] = useState(
    initialSiteId === ALL_SITES && sites.length > 1
      ? ALL_SITES
      : sites.some((s) => s.id === initialSiteId)
        ? initialSiteId!
        : (sites[0]?.id ?? "")
  );
  const isAll = siteId === ALL_SITES;

  // 전체: 담당 사업장 전부(범위는 RLS가 이미 한정). 건물명이 사업장끼리 겹치므로 목록에 사업장명을 붙인다.
  const rows = useMemo(
    () => (isAll ? extinguishers : extinguishers.filter((e) => e.site_id === siteId)),
    [extinguishers, siteId, isAll]
  );

  // 사업장별 건수를 버튼에 함께 표시해 어디에 교체 대상이 몰려 있는지 바로 보이게 한다.
  const countBySite = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of extinguishers) map.set(e.site_id, (map.get(e.site_id) ?? 0) + 1);
    return map;
  }, [extinguishers]);

  const expired = rows.filter((e) => e.lifecycle_status === "expired").length;

  return (
    <div className="flex flex-col gap-4">
      <SiteFilterButtons sites={sites} value={siteId} onChange={setSiteId} counts={countBySite} />

      <p className="text-muted-foreground text-sm">
        교체 대상 {rows.length}대
        {expired > 0 ? ` · 이미 만료 ${expired}대` : ""}
      </p>

      <LifecycleList rows={rows} showSite={isAll} />
    </div>
  );
}
