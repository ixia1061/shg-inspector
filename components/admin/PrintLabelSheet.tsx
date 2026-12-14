"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LabelCard } from "@/components/admin/LabelCard";
import type { LabelLayout } from "@/components/admin/LabelSizeControls";

export interface PrintLabel {
  payload: string;
  code: string;
  location: string;
}

/**
 * 라벨 프린터용 인쇄 시트. 선택한 라벨을 지정한 크기(mm)로 "한 장에 하나씩" 인쇄한다.
 * 화면에서는 숨기고(QR은 미리 생성됨) 인쇄할 때만 표시된다. `@page`로 라벨 규격을 지정하므로
 * 라벨 프린터(Zebra 등)나 브라우저 PDF 저장에서 정확한 크기로 출력된다.
 */
export function PrintLabelSheet({
  labels,
  widthMm,
  heightMm,
  showLocation,
  layout,
}: {
  labels: PrintLabel[];
  widthMm: number;
  heightMm: number;
  showLocation: boolean;
  layout: LabelLayout;
}) {
  // 시트를 body 직하위로 옮겨(portal) 인쇄 시 나머지 화면을 display:none으로 완전히 없앤다.
  // visibility:hidden만 쓰면 숨긴 화면이 자리를 차지해 라벨 뒤에 빈 페이지(빈 라벨)가 붙는다.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const css = `
@media screen { #pl-sheet { display: none; } }
@media print {
  @page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; height: auto !important; overflow: visible !important; }
  body > *:not(#pl-sheet) { display: none !important; }
  #pl-sheet { display: block !important; }
  /* globals.css의 레거시 인쇄 규칙(body * visibility hidden)이 시트까지 숨기므로 되살린다 */
  #pl-sheet, #pl-sheet * { visibility: visible !important; }
  #pl-sheet .pl-label { width: ${widthMm}mm; height: ${heightMm}mm; overflow: hidden; break-after: page; page-break-after: always; }
  #pl-sheet .pl-label:last-child { break-after: auto; page-break-after: auto; }
}
  `;

  if (!mounted) return null;

  return createPortal(
    <>
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <div id="pl-sheet">
        {labels.map((l, i) => (
          <div key={`${l.code}-${i}`} className="pl-label">
            <LabelCard
              payload={l.payload}
              code={l.code}
              location={l.location}
              widthMm={widthMm}
              heightMm={heightMm}
              showLocation={showLocation}
              layout={layout}
            />
          </div>
        ))}
      </div>
    </>,
    document.body,
  );
}
