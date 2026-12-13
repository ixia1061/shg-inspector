"use client";

import { ChevronRight, QrCode } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

import { ALL_SITES, SiteFilterButtons } from "@/components/admin/SiteFilterButtons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { Site } from "@/types/domain";

/** 마지막에 고른 사업장을 이 기기에 기억한다. */
const STORAGE_KEY = "inspector-status-site";
const noSubscribe = () => () => {};

function readStoredSite(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export interface BuildingSummary {
  id: string;
  siteId: string;
  label: string;
  /** 사업장 하나만 볼 때 쓰는 사업장명 없는 이름 */
  shortLabel: string;
  total: number;
  inspected: number;
  pending: number;
  expired: number;
  due30: number;
  due90: number;
}

/** 카드를 눌러 들어오는 보기. 건물별 개수만 보여주고, 건물을 누르면 그 건물의 해당 목록(탭)이 열린다. */
type View = "all" | "done" | "pending" | "lifecycle";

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

export function InspectorStatusClient({
  sites,
  buildings: everyBuilding,
  view,
}: {
  /** 담당 사업장(소화기 많은 순) */
  sites: Site[];
  buildings: BuildingSummary[];
  view: View | null;
}) {
  const stored = useSyncExternalStore(noSubscribe, readStoredSite, () => null);
  const [picked, setPicked] = useState<string | null>(null);
  const wanted = picked ?? stored;
  // 담당 사업장이 하나면 선택이 필요 없고, 기억해 둔 사업장이 범위에서 빠졌으면 첫 사업장을 쓴다.
  const siteId =
    sites.length <= 1
      ? ALL_SITES
      : wanted === ALL_SITES || sites.some((s) => s.id === wanted)
        ? (wanted as string)
        : sites[0].id;

  function chooseSite(next: string) {
    setPicked(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // 저장할 수 없는 환경이면 이번 화면에서만 적용한다.
    }
  }

  const allBuildings =
    siteId === ALL_SITES ? everyBuilding : everyBuilding.filter((b) => b.siteId === siteId);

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

  const rowsTotal = allBuildings.reduce((n, b) => n + b.total, 0);
  const doneTotal = allBuildings.reduce((n, b) => n + b.inspected, 0);
  const notInspectedTotal = rowsTotal - doneTotal;
  const lifecycleAlerts = allBuildings.reduce((n, b) => n + b.expired + b.due30 + b.due90, 0);

  // 같은 카드를 다시 누르면 전체 건물 목록으로 돌아온다.
  const toggle = (target: View) => (view === target ? "/status" : `/status?view=${target}`);

  const summaryCards = [
    { label: "총 소화기", value: rowsTotal, target: "all" as const },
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

      {sites.length > 1 && (
        <SiteFilterButtons sites={sites} value={siteId} onChange={chooseSite} />
      )}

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
              <p className="truncate text-sm font-medium">{siteId === ALL_SITES ? b.label : b.shortLabel}</p>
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
