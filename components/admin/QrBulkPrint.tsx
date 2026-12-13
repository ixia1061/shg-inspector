"use client";

import { CheckCheck, Flag, Printer, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";

import { LabelCard } from "@/components/admin/LabelCard";
import { DEFAULT_LABEL_SIZE, LabelSizeControls } from "@/components/admin/LabelSizeControls";
import { PrintLabelSheet } from "@/components/admin/PrintLabelSheet";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { buildQrPayload } from "@/lib/qr/encode";
import { createClient } from "@/lib/supabase/client";
import { formatKstDate } from "@/lib/utils/datetime";
import {
  LABEL_REPRINT_REASON_LABEL,
  MANUAL_LABEL_REPRINT_REASONS,
} from "@/lib/utils/labelReprint";
import { formatShortLocation } from "@/lib/utils/location";
import { formatPartLabel, partsForSite } from "@/lib/utils/part";
import { PRACTICE_CODE, PRACTICE_LABEL_NOTE } from "@/lib/utils/practice";
import { normalizeSearchText } from "@/lib/utils/search";
import { compareAssetCode } from "@/lib/utils/sort";
import type { LabelReprintReason } from "@/types/database.types";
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

/** QR 라벨 재출력 필요 표시(소화기당 1건) */
export interface LabelReprintMark {
  id: string;
  reason: LabelReprintReason;
  flaggedAt: string | null;
}

export function QrBulkPrint({
  extinguishers,
  sites,
  parts,
  reprint,
}: {
  extinguishers: ExtinguisherListItem[];
  sites: Site[];
  parts: ManagementPart[];
  reprint: LabelReprintMark[];
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [siteId, setSiteId] = useState("all");
  const [partId, setPartId] = useState("all");
  const [buildingState, setBuildingState] = useState("all");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [labelSize, setLabelSize] = useState(DEFAULT_LABEL_SIZE);
  // "전체" / "재출력 필요" 탭 — 재출력 필요 탭은 표시된 소화기만 모아 보여준다.
  const [tab, setTab] = useState<"all" | "reprint">("all");
  const [manualReason, setManualReason] = useState<LabelReprintReason>("replaced");
  const [marking, setMarking] = useState(false);

  const reprintById = useMemo(() => new Map(reprint.map((r) => [r.id, r])), [reprint]);
  // 지금 목록에 보이는(권한 범위 내) 소화기 중 재출력이 필요한 것의 수
  const reprintCount = useMemo(
    () => extinguishers.filter((e) => reprintById.has(e.id)).length,
    [extinguishers, reprintById]
  );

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

  /** 사업장을 바꿀 때, 선택돼 있던 파트가 그 사업장 소속이 아니면 파트 선택을 푼다. */
  function changeSite(next: string) {
    setSiteId(next);
    if (partId !== "all" && !partsForSite(parts, next).some((p) => p.id === partId)) {
      setPartId("all");
    }
  }

  const filtered = useMemo(() => {
    // 소화기 관리와 같은 규칙 — 검색어·비교 대상 양쪽의 공백을 지우고,
    // 위치는 표시용 구분자 ">"도 뺀다(`1동 1층`처럼 이어서 칠 수 있게).
    const kw = normalizeSearchText(search);
    return extinguishers
      .filter((e) => {
        if (siteId !== "all" && e.site_id !== siteId) return false;
        if (tab === "reprint" && !reprintById.has(e.id)) return false;
        if (partId !== "all" && e.part_id !== partId) return false;
        if (buildingId !== "all" && String(e.building_id) !== buildingId) return false;
        if (status !== "all" && e.lifecycle_status !== (status as LifecycleStatus)) return false;
        if (
          kw &&
          !normalizeSearchText(e.asset_code).includes(kw) &&
          !normalizeSearchText(e.serial_no).includes(kw) &&
          !normalizeSearchText(formatShortLocation(e).replace(/>/g, "")).includes(kw)
        )
          return false;
        return true;
      })
      .sort((a, b) => compareAssetCode(a.asset_code, b.asset_code));
  }, [extinguishers, siteId, partId, buildingId, status, search, tab, reprintById]);

  // TEST 라벨은 소화기 목록과 별개라 선택·재출력 표시에 섞이지 않는다.
  const [includePractice, setIncludePractice] = useState(false);

  const selectedRows = useMemo(
    () =>
      extinguishers
        .filter((e) => selected.has(e.id))
        .sort((a, b) => compareAssetCode(a.asset_code, b.asset_code)),
    [extinguishers, selected]
  );

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllFiltered() {
    setSelected((prev) => new Set([...prev, ...filtered.map((e) => e.id)]));
  }

  /** 선택한 소화기의 재출력 표시를 일괄 변경한다. reason이 null이면 "교체 완료"(표시 해제). */
  async function updateReprintMarks(reason: LabelReprintReason | null) {
    const ids = [...selected];
    if (ids.length === 0) return;
    setMarking(true);
    const supabase = createClient();
    const patch = reason
      ? { label_reprint_reason: reason, label_reprint_flagged_at: new Date().toISOString() }
      : { label_reprint_reason: null, label_reprint_flagged_at: null, label_reprint_note: null };
    // 주소 길이 제한을 피해 나눠서 보낸다(권한 밖 소화기는 RLS가 알아서 제외).
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await supabase
        .from("extinguishers")
        .update(patch)
        .in("id", ids.slice(i, i + 100));
      if (error) {
        setMarking(false);
        toast.error("저장에 실패했습니다", { description: error.message });
        return;
      }
    }
    setMarking(false);
    toast.success(
      reason
        ? `${ids.length}개를 재출력 필요로 표시했습니다`
        : `${ids.length}개를 교체 완료 처리했습니다`
    );
    setSelected(new Set());
    startRefresh(() => router.refresh());
  }

  const labels = [
    ...(includePractice
      ? [{ payload: buildQrPayload(PRACTICE_CODE), code: PRACTICE_CODE, location: PRACTICE_LABEL_NOTE }]
      : []),
    ...selectedRows.map((e) => ({
      payload: buildQrPayload(e.asset_code),
      code: e.asset_code,
      location: formatShortLocation(e),
    })),
  ];

  const allFilteredSelected = filtered.length > 0 && filtered.every((e) => selected.has(e.id));

  return (
    <div className="flex flex-col gap-4">
      {/* 필터/도구 (인쇄물에서는 숨김) */}
      <div className="flex flex-col gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={tab === "all" ? "default" : "outline"}
            onClick={() => setTab("all")}
          >
            전체
          </Button>
          <Button
            size="sm"
            variant={tab === "reprint" ? "default" : "outline"}
            onClick={() => setTab("reprint")}
          >
            재출력 필요 ({reprintCount})
          </Button>
        </div>
        {tab === "reprint" && (
          <p className="text-muted-foreground text-xs">
            관리번호 변경(차량 이동 포함)·라벨 훼손·소화기 교체로 새 라벨이 필요한 소화기입니다.
            선택해 인쇄한 뒤 현장에 붙이고 <b>교체 완료</b>를 눌러 목록에서 빼세요. 관리번호
            변경은 점검자가 새 라벨을 스캔하면 자동으로 빠집니다.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Input
            placeholder="관리번호·제조번호·위치 검색"
            value={search}
            className="w-56"
            onChange={(e) => setSearch(e.target.value)}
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
          <Select items={partItems} value={partId} onValueChange={(v) => setPartId(v ?? "all")}>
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
            onValueChange={(v) => setBuildingState(v ?? "all")}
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
          <Select items={STATUS_OPTIONS} value={status} onValueChange={(v) => setStatus(v ?? "all")}>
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
          <Button
            variant="outline"
            size="sm"
            onClick={() => startRefresh(() => router.refresh())}
            disabled={refreshing}
          >
            <RefreshCw className={refreshing ? "size-4 animate-spin" : "size-4"} /> 새로고침
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={selectAllFiltered} disabled={filtered.length === 0}>
            필터 결과 전체 선택 ({filtered.length})
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelected(new Set())}
            disabled={selected.size === 0}
          >
            선택 해제
          </Button>
          <Button onClick={() => window.print()} disabled={labels.length === 0}>
            <Printer className="size-4" /> 선택 {labels.length}개 QR 인쇄
          </Button>
          {tab === "reprint" ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void updateReprintMarks(null)}
              disabled={selected.size === 0 || marking}
            >
              <CheckCheck className="size-4" /> 선택 교체 완료
            </Button>
          ) : (
            <>
              <Select
                items={MANUAL_LABEL_REPRINT_REASONS}
                value={manualReason}
                onValueChange={(v) => setManualReason((v ?? "replaced") as LabelReprintReason)}
              >
                <SelectTrigger className="h-8 w-32">
                  <SelectValue placeholder="사유" />
                </SelectTrigger>
                <SelectContent>
                  {MANUAL_LABEL_REPRINT_REASONS.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void updateReprintMarks(manualReason)}
                disabled={selected.size === 0 || marking}
              >
                <Flag className="size-4" /> 재출력 필요로 표시
              </Button>
            </>
          )}
          <span className="text-muted-foreground ml-auto text-sm">
            선택 {selected.size}개 · 필터 {filtered.length}개
          </span>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2 text-sm">
          <Checkbox
            checked={includePractice}
            onCheckedChange={(c) => setIncludePractice(c === true)}
          />
          <span>
            <b>TEST QR 인쇄</b>
            <span className="text-muted-foreground block text-xs">
              신규 가입자에게 나눠 주는 연습 라벨입니다. 점검자가 스캔해 점검해도 기록이 남지
              않으며, 어느 사업장에서나 함께 씁니다.
            </span>
          </span>
        </label>

        {/* 라벨 크기/내용 옵션 (공용) */}
        <LabelSizeControls onChange={setLabelSize} />

        {/* 실제 라벨 미리보기 (선택 첫 항목) */}
        {labels.length > 0 && (
          <div className="flex flex-col items-center gap-1">
            <p className="text-muted-foreground text-xs">
              미리보기 (선택 {labels.length}개 중 첫 항목)
            </p>
            <div className="inline-block rounded-md border bg-white p-1 shadow-sm">
              <LabelCard
                payload={labels[0].payload}
                code={labels[0].code}
                location={labels[0].location}
                widthMm={labelSize.widthMm}
                heightMm={labelSize.heightMm}
                showLocation={labelSize.showLocation}
              />
            </div>
          </div>
        )}

        {/* 선택 목록 */}
        <div className="max-h-[480px] overflow-y-auto rounded-md border">
          <label className="bg-muted/50 flex items-center gap-3 border-b px-3 py-2 text-sm font-medium">
            <Checkbox
              checked={allFilteredSelected}
              onCheckedChange={(c) => (c === true ? selectAllFiltered() : setSelected(new Set()))}
            />
            <span>관리번호</span>
            <span className="text-muted-foreground">위치</span>
          </label>
          {filtered.length ? (
            filtered.map((e) => (
              <label
                key={e.id}
                className="hover:bg-accent flex cursor-pointer items-center gap-3 border-b px-3 py-2 last:border-0"
              >
                <Checkbox checked={selected.has(e.id)} onCheckedChange={() => toggle(e.id)} />
                <span className="w-32 shrink-0 font-mono text-sm font-medium">{e.asset_code}</span>
                <span className="text-muted-foreground truncate text-sm">{formatShortLocation(e)}</span>
                {reprintById.has(e.id) && (
                  <span className="ml-auto shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                    {LABEL_REPRINT_REASON_LABEL[reprintById.get(e.id)!.reason]}
                    {reprintById.get(e.id)!.flaggedAt
                      ? ` · ${formatKstDate(reprintById.get(e.id)!.flaggedAt!)}`
                      : ""}
                  </span>
                )}
              </label>
            ))
          ) : (
            <p className="text-muted-foreground px-3 py-8 text-center text-sm">
              {tab === "reprint" ? "재출력이 필요한 소화기가 없습니다." : "검색 결과가 없습니다."}
            </p>
          )}
        </div>
        <p className="text-muted-foreground text-xs">
          체크한 소화기의 QR 라벨이 인쇄됩니다. 소화기를 새로 등록하거나 관리번호가 바뀌면
          &quot;새로고침&quot;을 눌러 최신 목록을 불러오세요.
        </p>
      </div>

      {/* 인쇄 영역: 선택 라벨을 지정 크기(mm)로 한 장씩 출력 */}
      <PrintLabelSheet
        labels={labels}
        widthMm={labelSize.widthMm}
        heightMm={labelSize.heightMm}
        showLocation={labelSize.showLocation}
      />
    </div>
  );
}
