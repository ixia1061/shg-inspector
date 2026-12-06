"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { LIST_PAGE_SIZE } from "@/hooks/usePagination";
import { formatKstDate } from "@/lib/utils/datetime";
import { AdminInspectDialog } from "@/components/admin/AdminInspectDialog";
import { LifecycleStatusBadge } from "@/components/shared/StatusBadge";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatShortLocation } from "@/lib/utils/location";
import { formatPartLabel, partsForSite } from "@/lib/utils/part";
import { normalizeSearchText } from "@/lib/utils/search";
import { compareAssetCode } from "@/lib/utils/sort";
import type {
  ExtinguisherListItem,
  LifecycleStatus,
  ManagementPart,
  Site,
} from "@/types/domain";

const STATUS_OPTIONS = [
  { value: "all", label: "전체 상태" },
  { value: "normal", label: "정상" },
  { value: "due_90", label: "교체 90일 전" },
  { value: "due_30", label: "교체 30일 전" },
  { value: "expired", label: "만료" },
  { value: "none", label: "내용연수 없음" },
];

const PAGE_SIZE = LIST_PAGE_SIZE;

export function ExtinguisherListClient({
  extinguishers,
  sites,
  parts,
  initial,
}: {
  extinguishers: ExtinguisherListItem[];
  sites: Site[];
  parts: ManagementPart[];
  /** 주소(쿼리)에서 읽은 초기 상태 — 상세를 보고 뒤로 왔을 때 목록을 그대로 되살린다 */
  initial: { site: string; part: string; building: string; status: string; q: string; page: number };
}) {
  const [siteId, setSiteId] = useState(initial.site);
  const [partId, setPartId] = useState(initial.part);
  const [buildingState, setBuildingState] = useState(initial.building);
  const [status, setStatus] = useState(initial.status);
  const [search, setSearch] = useState(initial.q);
  const [page, setPage] = useState(initial.page);
  // 첫 렌더에서는 주소를 덮어쓰지 않는다. 아래 복원 효과가 먼저 돌아 상태를 맞춘 뒤,
  // 그 결과로 다시 렌더될 때부터 주소에 반영한다.
  const firstRun = useRef(true);

  // 마운트할 때 **주소를 직접 읽어** 상태를 되살린다.
  // 서버가 넘겨준 initial만 믿으면 안 되는 이유: 뒤로 올 때 Next가 캐시해 둔 옛 화면
  // (필터 없이 처음 들어왔을 때의 트리)을 그대로 되살려 initial이 1페이지로 남아 있다.
  // 주소창에는 실제로 보던 ?page=4가 복원돼 있으므로 그 값을 기준으로 삼는다.
  // popstate도 같이 들어, 브라우저 앞/뒤로가기에서도 목록이 주소를 따라간다.
  useEffect(() => {
    const applyFromUrl = () => {
      const q = new URLSearchParams(window.location.search);
      setSiteId(q.get("site") ?? "all");
      setPartId(q.get("part") ?? "all");
      setBuildingState(q.get("building") ?? "all");
      setStatus(q.get("status") ?? "all");
      setSearch(q.get("q") ?? "");
      setPage(Math.max(0, (Number(q.get("page")) || 1) - 1));
    };
    applyFromUrl();
    window.addEventListener("popstate", applyFromUrl);
    return () => window.removeEventListener("popstate", applyFromUrl);
  }, []);

  const siteItems = useMemo(
    () => [{ value: "all", label: "전체 사업장" }, ...sites.map((s) => ({ value: s.id, label: s.name }))],
    [sites]
  );

  // 사업장을 고르면 그 사업장의 파트만 선택지에 남긴다.
  const visibleParts = useMemo(() => partsForSite(parts, siteId), [parts, siteId]);
  const partItems = useMemo(
    () => [
      { value: "all", label: "전체 관리파트" },
      ...visibleParts.map((p) => ({ value: p.id, label: formatPartLabel(p) })),
    ],
    [visibleParts]
  );

  // 건물 선택지는 지금 사업장·파트 조건에 해당하는 소화기가 실제로 있는 건물만 보인다.
  // 건물명은 사업장끼리 겹치므로(관리동 등) 전체 사업장을 볼 때만 사업장명을 앞에 붙인다.
  const buildingItems = useMemo(() => {
    const siteName = new Map(sites.map((s) => [s.id, s.name]));
    const map = new Map<string, { value: string; label: string; sort: string }>();
    for (const e of extinguishers) {
      if (siteId !== "all" && e.site_id !== siteId) continue;
      if (partId !== "all" && e.part_id !== partId) continue;
      if (e.building_id == null) continue;
      const key = String(e.building_id);
      if (map.has(key)) continue;
      const base = `${e.building_no}동 ${e.building_name ?? ""}`.trim();
      const prefix = siteId === "all" ? `${siteName.get(e.site_id) ?? ""} · ` : "";
      map.set(key, {
        value: key,
        label: prefix + base,
        sort: `${siteName.get(e.site_id) ?? ""}\u0000${String(e.building_no ?? 0).padStart(6, "0")}`,
      });
    }
    return [
      { value: "all", label: "전체 건물" },
      ...[...map.values()].sort((a, b) => a.sort.localeCompare(b.sort, "ko")),
    ];
  }, [extinguishers, sites, siteId, partId]);
  // 사업장·파트를 바꿔 선택돼 있던 건물이 선택지에서 사라지면 자동으로 "전체 건물"로 취급한다.
  const buildingId = buildingItems.some((b) => b.value === buildingState) ? buildingState : "all";

  // 필터·페이지를 주소에 남긴다. history.replaceState라 Next 라우팅을 타지 않아
  // 서버 왕복 없이 즉시 반응하는 동작은 그대로고, 상세로 갔다가 뒤로 오면
  // 위 효과가 이 주소를 읽어 보던 페이지·필터를 되살린다.
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const q = new URLSearchParams();
    if (siteId !== "all") q.set("site", siteId);
    if (partId !== "all") q.set("part", partId);
    if (buildingId !== "all") q.set("building", buildingId);
    if (status !== "all") q.set("status", status);
    if (search.trim()) q.set("q", search.trim());
    if (page > 0) q.set("page", String(page + 1));
    const qs = q.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, [siteId, partId, buildingId, status, search, page]);

  /** 사업장을 바꿀 때, 선택돼 있던 파트가 그 사업장 소속이 아니면 파트 선택을 푼다. */
  function changeSite(next: string) {
    setSiteId(next);
    if (partId !== "all" && !partsForSite(parts, next).some((p) => p.id === partId)) {
      setPartId("all");
    }
    resetPage();
  }

  // 클라이언트에서 즉시 필터 (서버 왕복 없음)
  const filtered = useMemo(() => {
    // 검색어와 비교 대상 모두 공백을 지운다 — 띄어쓰기를 정확히 맞추지 않아도 찾히게.
    const kw = normalizeSearchText(search);
    return extinguishers
      .filter((e) => {
        if (siteId !== "all" && e.site_id !== siteId) return false;
        if (partId !== "all" && e.part_id !== partId) return false;
        if (buildingId !== "all" && String(e.building_id) !== buildingId) return false;
        if (status !== "all" && e.lifecycle_status !== (status as LifecycleStatus)) return false;
        if (
          kw &&
          !normalizeSearchText(e.asset_code).includes(kw) &&
          !normalizeSearchText(e.serial_no).includes(kw) &&
          // 위치도 한글로 검색 (건물명/층/설치위치, 차량은 번호판/차종/부서).
          // 구분자 ">"는 화면 표시용이라 검색 대상에서 뺀다 — `1동 1층`처럼 이어서 칠 수 있게.
          !normalizeSearchText(formatShortLocation(e).replace(/>/g, "")).includes(kw)
        )
          return false;
        return true;
      })
      .sort((a, b) => compareAssetCode(a.asset_code, b.asset_code));
  }, [extinguishers, siteId, partId, buildingId, status, search]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  // 필터가 바뀌면 첫 페이지로
  function resetPage() {
    setPage(0);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="관리번호·제조번호·위치 검색"
          value={search}
          className="w-56"
          onChange={(e) => {
            setSearch(e.target.value);
            resetPage();
          }}
        />
        <Select items={siteItems} value={siteId} onValueChange={(v) => changeSite(v ?? "all")}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="사업장" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">전체 사업장</SelectItem>
            {sites.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={partItems}
          value={partId}
          onValueChange={(v) => {
            setPartId(v ?? "all");
            resetPage();
          }}
        >
          <SelectTrigger className="w-44">
            <SelectValue placeholder="관리파트" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">전체 관리파트</SelectItem>
            {visibleParts.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {formatPartLabel(p)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          items={buildingItems}
          value={buildingId}
          onValueChange={(v) => {
            setBuildingState(v ?? "all");
            resetPage();
          }}
        >
          <SelectTrigger className="w-52">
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
        <Select
          items={STATUS_OPTIONS}
          value={status}
          onValueChange={(v) => {
            setStatus(v ?? "all");
            resetPage();
          }}
        >
          <SelectTrigger className="w-40">
            <SelectValue placeholder="상태" />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-muted-foreground ml-auto text-sm">
          총 {filtered.length}대
        </span>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>관리번호</TableHead>
            <TableHead>위치</TableHead>
            <TableHead>종류/제조번호</TableHead>
            <TableHead>내용연수 상태</TableHead>
            <TableHead>최근 점검</TableHead>
            <TableHead className="text-right">점검</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {pageRows.length ? (
            pageRows.map((e) => (
              <TableRow key={e.id}>
                <TableCell>
                  <Link href={`/extinguishers/${e.id}`} className="font-mono font-medium hover:underline">
                    {e.asset_code}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">{formatShortLocation(e)}</TableCell>
                <TableCell>
                  {e.extinguisher_type_name}
                  {e.capacity ? ` (${e.capacity})` : ""}
                  {e.serial_no ? (
                    <div className="text-muted-foreground text-xs">제조번호 {e.serial_no}</div>
                  ) : null}
                </TableCell>
                <TableCell>
                  <LifecycleStatusBadge status={e.lifecycle_status} />
                  <div className="text-muted-foreground mt-0.5 text-xs">
                    제조 {e.manufacture_date.slice(0, 7)}
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {e.last_inspected_at
                    ? formatKstDate(e.last_inspected_at)
                    : "이력 없음"}
                </TableCell>
                <TableCell className="text-right">
                  <AdminInspectDialog extinguisher={e} />
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={6} className="text-muted-foreground text-center">
                검색 결과가 없습니다.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <Pagination page={current} pageCount={pageCount} onPageChange={setPage} />
    </div>
  );
}
