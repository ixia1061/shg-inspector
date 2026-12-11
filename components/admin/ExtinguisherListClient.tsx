"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { LIST_PAGE_SIZE } from "@/hooks/usePagination";
import { formatKstDate } from "@/lib/utils/datetime";
import { NAV_RESET_EVENT } from "@/lib/utils/navReset";
import { AdminInspectDialog } from "@/components/admin/AdminInspectDialog";
import { LifecycleStatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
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
  initial: {
    site: string;
    part: string;
    building: string;
    status: string;
    q: string;
    page: number;
    view: "browse" | "list";
  };
}) {
  // browse: 사업장 → 건물 카드로 좁혀 들어가는 화면(기본), list: 기존 전체 목록 + 필터 화면
  const [mode, setMode] = useState<"browse" | "list">(initial.view);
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
      setMode(q.get("view") === "list" ? "list" : "browse");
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

  // 사이드바에서 "소화기 관리"를 다시 누르면 보던 단계와 무관하게 첫 화면(사업장 카드)으로 돌아간다.
  useEffect(() => {
    const reset = (ev: Event) => {
      if ((ev as CustomEvent<string>).detail !== "/extinguishers") return;
      setMode("browse");
      setSiteId("all");
      setPartId("all");
      setBuildingState("all");
      setStatus("all");
      setSearch("");
      setPage(0);
    };
    window.addEventListener(NAV_RESET_EVENT, reset);
    return () => window.removeEventListener(NAV_RESET_EVENT, reset);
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
    if (mode === "list") q.set("view", "list");
    if (siteId !== "all") q.set("site", siteId);
    if (partId !== "all") q.set("part", partId);
    if (buildingId !== "all") q.set("building", buildingId);
    if (status !== "all") q.set("status", status);
    if (search.trim()) q.set("q", search.trim());
    if (page > 0) q.set("page", String(page + 1));
    const qs = q.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, [mode, siteId, partId, buildingId, status, search, page]);

  /** 사업장을 바꿀 때, 선택돼 있던 파트가 그 사업장 소속이 아니면 파트 선택을 푼다. */
  function changeSite(next: string) {
    setSiteId(next);
    if (partId !== "all" && !partsForSite(parts, next).some((p) => p.id === partId)) {
      setPartId("all");
    }
    resetPage();
  }

  // ── 화면 모드 판정 ────────────────────────────────────────────
  // 검색어가 있으면(탐색 모드) 보던 단계와 상관없이 전체 소화기에서 바로 결과를 보여준다.
  const searching = search.trim().length > 0;
  const globalSearch = mode === "browse" && searching;
  // 건물을 골랐거나 상태 필터가 걸려 있으면(주소로 들어온 경우 포함) 목록을 보여준다.
  const showList = mode === "list" || searching || buildingId !== "all" || status !== "all";
  const drill = mode === "browse" && !searching && showList;

  // 클라이언트에서 즉시 필터 (서버 왕복 없음)
  const filtered = useMemo(() => {
    const fSite = globalSearch ? "all" : siteId;
    const fPart = globalSearch ? "all" : partId;
    const fBuilding = globalSearch ? "all" : buildingId;
    const fStatus = globalSearch ? "all" : status;
    // 검색어와 비교 대상 모두 공백을 지운다 — 띄어쓰기를 정확히 맞추지 않아도 찾히게.
    const kw = normalizeSearchText(search);
    return extinguishers
      .filter((e) => {
        if (fSite !== "all" && e.site_id !== fSite) return false;
        if (fPart !== "all" && e.part_id !== fPart) return false;
        if (fBuilding !== "all" && String(e.building_id) !== fBuilding) return false;
        if (fStatus !== "all" && e.lifecycle_status !== (fStatus as LifecycleStatus)) return false;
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
  }, [extinguishers, siteId, partId, buildingId, status, search, globalSearch]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  // ── 카드 탐색 데이터 ──────────────────────────────────────────
  // 담당 사업장이 하나뿐이면(남부 관리자 등) 사업장 카드는 건너뛰고 바로 건물로 들어간다.
  const onlySiteId = sites.length === 1 ? sites[0].id : null;
  const browseSiteId = siteId !== "all" ? siteId : onlySiteId ?? "all";
  const browseSite = sites.find((s) => s.id === browseSiteId) ?? null;
  const browseParts = useMemo(() => partsForSite(parts, browseSiteId), [parts, browseSiteId]);
  const partName = useMemo(() => new Map(parts.map((p) => [p.id, p.name])), [parts]);

  const siteCards = useMemo(() => {
    const map = new Map<string, CardStat>();
    for (const e of extinguishers) addStat(map, e.site_id, e);
    return sites.map((s) => ({ id: s.id, name: s.name, ...(map.get(s.id) ?? emptyStat()) }));
  }, [extinguishers, sites]);

  const buildingCards = useMemo(() => {
    if (browseSiteId === "all") return [];
    const map = new Map<string, CardStat & { no: number; name: string; parts: Map<string, number> }>();
    for (const e of extinguishers) {
      if (e.site_id !== browseSiteId || e.building_id == null) continue;
      if (partId !== "all" && e.part_id !== partId) continue;
      const key = String(e.building_id);
      let s = map.get(key);
      if (!s) {
        s = { ...emptyStat(), no: e.building_no ?? 0, name: e.building_name ?? "", parts: new Map() };
        map.set(key, s);
      }
      addStatTo(s, e);
      s.parts.set(e.part_id, (s.parts.get(e.part_id) ?? 0) + 1);
    }
    return [...map.entries()]
      .map(([id, s]) => ({ id, ...s }))
      .sort((a, b) => a.no - b.no);
  }, [extinguishers, browseSiteId, partId]);

  // 필터가 바뀌면 첫 페이지로
  function resetPage() {
    setPage(0);
  }

  function openSite(id: string) {
    changeSite(id);
    setBuildingState("all");
  }

  function openBuilding(id: string) {
    setSiteId(browseSiteId);
    setBuildingState(id);
    resetPage();
  }

  /** 카드 탐색의 맨 처음(사업장 단계)으로 돌아간다. */
  function backToBrowseRoot() {
    setMode("browse");
    setSiteId("all");
    setPartId("all");
    setBuildingState("all");
    setStatus("all");
    setSearch("");
    resetPage();
  }

  /** 사업장은 유지하고 건물 선택만 푼다(건물 카드 단계로). */
  function backToBuildings() {
    setBuildingState("all");
    setStatus("all");
    resetPage();
  }

  const drillBuilding = buildingItems.find((b) => b.value === buildingId);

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
        {mode === "browse" ? (
          <Button
            variant="outline"
            onClick={() => {
              setMode("list");
              resetPage();
            }}
          >
            전체 목록으로 보기
          </Button>
        ) : (
          <Button variant="outline" onClick={backToBrowseRoot}>
            사업장·건물별로 보기
          </Button>
        )}
        {showList && <span className="text-muted-foreground ml-auto text-sm">총 {filtered.length}대</span>}
      </div>

      {/* 기존 전체 목록 모드: 사업장·파트·건물·상태 필터 */}
      {mode === "list" && (
        <div className="flex flex-wrap items-center gap-2">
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
          <StatusSelect status={status} onChange={(v) => { setStatus(v); resetPage(); }} />
        </div>
      )}

      {/* 검색 중(탐색 모드): 전체에서 찾는다는 안내 */}
      {globalSearch && (
        <p className="text-muted-foreground text-sm">
          전체 사업장에서 검색한 결과입니다. 검색어를 지우면 보던 화면으로 돌아갑니다.
        </p>
      )}

      {/* 탐색 모드에서 건물까지 들어온 경우: 경로 + 상태 필터 */}
      {drill && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {sites.length > 1 && (
            <>
              <button type="button" className="text-muted-foreground hover:underline" onClick={backToBrowseRoot}>
                전체 사업장
              </button>
              <span className="text-muted-foreground">›</span>
            </>
          )}
          {browseSite && (
            <>
              <button type="button" className="text-muted-foreground hover:underline" onClick={backToBuildings}>
                {browseSite.name}
              </button>
              <span className="text-muted-foreground">›</span>
            </>
          )}
          <span className="font-medium">{drillBuilding && buildingId !== "all" ? drillBuilding.label : "전체 건물"}</span>
          <StatusSelect status={status} onChange={(v) => { setStatus(v); resetPage(); }} className="ml-auto" />
        </div>
      )}

      {/* 카드 탐색: 사업장 단계 */}
      {!showList && browseSiteId === "all" && (
        <>
          <p className="text-muted-foreground text-sm">사업장을 선택하면 건물별로 볼 수 있습니다.</p>
          {siteCards.length ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {siteCards.map((s) => (
                <BrowseCard key={s.id} title={s.name} stat={s} onClick={() => openSite(s.id)} />
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground py-8 text-center text-sm">담당 사업장이 없습니다.</p>
          )}
        </>
      )}

      {/* 카드 탐색: 건물 단계 */}
      {!showList && browseSiteId !== "all" && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {sites.length > 1 && (
              <>
                <button type="button" className="text-muted-foreground hover:underline" onClick={backToBrowseRoot}>
                  전체 사업장
                </button>
                <span className="text-muted-foreground">›</span>
              </>
            )}
            <span className="font-medium">{browseSite?.name}</span>
            {browseParts.length > 1 && (
              <Select
                items={[
                  { value: "all", label: "전체 관리파트" },
                  ...browseParts.map((p) => ({ value: p.id, label: formatPartLabel(p) })),
                ]}
                value={partId}
                onValueChange={(v) => setPartId(v ?? "all")}
              >
                <SelectTrigger className="ml-auto w-44">
                  <SelectValue placeholder="관리파트" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">전체 관리파트</SelectItem>
                  {browseParts.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {formatPartLabel(p)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <p className="text-muted-foreground text-sm">건물을 선택하면 소화기 목록을 볼 수 있습니다.</p>
          {buildingCards.length ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {buildingCards.map((b) => (
                <BrowseCard
                  key={b.id}
                  title={`${b.no}동 ${b.name}`.trim()}
                  stat={b}
                  sub={
                    b.parts.size > 1
                      ? [...b.parts.entries()]
                          .map(([pid, n]) => `${partName.get(pid) ?? ""} ${n}`)
                          .join(" · ")
                      : undefined
                  }
                  onClick={() => openBuilding(b.id)}
                />
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground py-8 text-center text-sm">등록된 소화기가 없습니다.</p>
          )}
        </>
      )}

      {showList && (
        <>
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
                      {e.last_inspected_at ? formatKstDate(e.last_inspected_at) : "이력 없음"}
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
        </>
      )}
    </div>
  );
}

// ── 카드 탐색 보조 ───────────────────────────────────────────────
type CardStat = { total: number; expired: number; soon: number };

function emptyStat(): CardStat {
  return { total: 0, expired: 0, soon: 0 };
}

/** 내용연수 만료 / 90일 이내 교체 예정 건수를 함께 센다. */
function addStatTo(s: CardStat, e: ExtinguisherListItem) {
  s.total += 1;
  if (e.lifecycle_status === "expired") s.expired += 1;
  else if (e.lifecycle_status === "due_30" || e.lifecycle_status === "due_90") s.soon += 1;
}

function addStat(map: Map<string, CardStat>, key: string, e: ExtinguisherListItem) {
  let s = map.get(key);
  if (!s) {
    s = emptyStat();
    map.set(key, s);
  }
  addStatTo(s, e);
}

function BrowseCard({
  title,
  stat,
  sub,
  onClick,
}: {
  title: string;
  stat: CardStat;
  sub?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="bg-card hover:bg-accent flex flex-col gap-1 rounded-lg border p-4 text-left transition-colors"
    >
      <span className="text-2xl font-bold">{title}</span>
      <span className="font-semibold">
        {stat.total}
        <span className="text-muted-foreground ml-0.5 text-sm font-normal">대</span>
      </span>
      {sub && <span className="text-muted-foreground text-xs">{sub}</span>}
      {(stat.expired > 0 || stat.soon > 0) && (
        <span className="mt-1 flex flex-wrap gap-x-3 text-xs">
          {stat.expired > 0 && <span className="text-red-600 dark:text-red-400">만료 {stat.expired}</span>}
          {stat.soon > 0 && <span className="text-amber-600 dark:text-amber-400">교체 임박 {stat.soon}</span>}
        </span>
      )}
    </button>
  );
}

function StatusSelect({
  status,
  onChange,
  className,
}: {
  status: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <Select items={STATUS_OPTIONS} value={status} onValueChange={(v) => onChange(v ?? "all")}>
      <SelectTrigger className={`w-40 ${className ?? ""}`}>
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
  );
}
