"use client";

import Link from "next/link";

import { formatKstDate } from "@/lib/utils/datetime";
import { Pagination } from "@/components/ui/pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LIST_PAGE_SIZE, usePagination } from "@/hooks/usePagination";
import { defectItemsText } from "@/lib/utils/inspection";
import { formatShortLocation } from "@/lib/utils/location";
import type { ExtinguisherOverview } from "@/types/domain";

const PAGE_SIZE = LIST_PAGE_SIZE;

/** timestamptz → KST 'YYYY-MM-DD' */
function kstDate(iso: string | null): string {
  if (!iso) return "";
  return formatKstDate(iso);
}

/**
 * 이번달 조치완료된 소화기 목록 — 불량항목·불량내용·조치내용을 확인용으로 표시(읽기 전용).
 * 매달 1일 점검이 새로 시작되면 자연히 초기화된다(이번달 조치만 노출).
 */
export function ResolvedActionList({
  rows,
  emptyMessage = "이번달 조치완료된 소화기가 없습니다.",
  resetKey,
  showSite = false,
}: {
  rows: ExtinguisherOverview[];
  emptyMessage?: string;
  /** "전체 사업장" 보기에서 건물명이 겹치지 않게 위치 앞에 사업장명을 붙인다 */
  showSite?: boolean;
  /** 지정하면 rows 참조 대신 이 값이 바뀔 때만 1페이지로 복귀(자동 갱신으로 rows가 새로 와도 페이지 유지) */
  resetKey?: string;
}) {
  const { page: current, setPage, pageCount, pageRows } = usePagination(
    rows,
    PAGE_SIZE,
    resetKey ?? rows,
  );

  return (
    <div className="flex flex-col gap-3">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>관리번호</TableHead>
            <TableHead>위치</TableHead>
            <TableHead>불량항목</TableHead>
            <TableHead>불량내용</TableHead>
            <TableHead>조치내용</TableHead>
            <TableHead>조치일</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {pageRows.length ? (
            pageRows.map((e) => (
              <TableRow key={e.id}>
                <TableCell>
                  <Link
                    href={`/extinguishers/${e.id}`}
                    className="font-mono font-medium hover:underline"
                  >
                    {e.asset_code}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {showSite && e.site_name ? `${e.site_name} › ` : ""}{formatShortLocation(e)}
                </TableCell>
                <TableCell className="text-sm">{defectItemsText(e) || "-"}</TableCell>
                <TableCell className="text-muted-foreground max-w-[12rem] text-sm">
                  {e.last_inspection_memo || "-"}
                </TableCell>
                <TableCell className="max-w-[14rem] text-sm font-medium text-green-700 dark:text-green-500">
                  {e.last_action_note || "-"}
                </TableCell>
                <TableCell className="text-muted-foreground text-sm whitespace-nowrap">
                  {kstDate(e.last_action_resolved_at)}
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={6} className="text-muted-foreground text-center">
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <Pagination page={current} pageCount={pageCount} onPageChange={setPage} />
    </div>
  );
}
