"use client";

/* eslint-disable @next/next/no-img-element */

import QRCode from "qrcode";
import { useEffect, useState } from "react";

import type { LabelLayout } from "@/components/admin/LabelSizeControls";

/**
 * 라벨 한 장의 시각적 배치 (미리보기·인쇄 공용). 크기를 mm로 받아 실제 라벨 비율로 렌더한다.
 * 세로형: QR(위) → 관리번호(굵게) → 위치(작게, 최대 2줄) 를 세로 가운데 정렬한다.
 * 가로형: QR(왼쪽, 크게) + 오른쪽 위 관리번호 · 오른쪽 아래 위치(최대 3줄).
 */
export function LabelCard({
  payload,
  code,
  location,
  widthMm,
  heightMm,
  showLocation,
  layout = "vertical",
}: {
  payload: string;
  code: string;
  location: string;
  widthMm: number;
  heightMm: number;
  showLocation: boolean;
  layout?: LabelLayout;
}) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let alive = true;
    // margin: 2 — 여백(quiet zone)을 PNG 안에 최소한으로 구워 넣어 라벨 CSS 레이아웃(pad/gap)과
    // 무관하게 스펙을 충족시킨다(margin 0은 하단 여백 부족, margin 4는 모듈 피치를 다시 깎아먹음).
    // errorCorrectionLevel: "Q" — 관리번호만 인코딩해 페이로드가 짧아진 만큼 생긴 여유를,
    // 소화기 라벨이 노출되는 오염/긁힘 환경에 대비한 복원력으로 돌린다.
    QRCode.toDataURL(payload, { width: 400, margin: 2, errorCorrectionLevel: "Q" })
      .then((d) => {
        if (alive) setSrc(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [payload]);

  const pad = Math.max(heightMm * 0.06, 1.2);
  const codeMm = Math.min(heightMm / 7.5, 4.2);
  const locMm = Math.min(heightMm / 11, 2.6);
  const gap = Math.max(heightMm * 0.03, 0.5);

  // 텍스트가 차지할 높이를 빼고 남는 공간에 QR을 넣어(가로도 넘지 않게) 세로 배치가 잘리지 않도록 한다.
  const codeH = codeMm * 1.3;
  const locH = showLocation ? locMm * 1.3 * 2 : 0;
  const gapCount = showLocation ? 2 : 1;
  const reserved = pad * 2 + codeH + locH + gap * gapCount;
  const qr = Math.max(Math.min(heightMm - reserved, widthMm - pad * 2), 6);

  if (layout === "horizontal") {
    const side = Math.min(heightMm * 0.8, widthMm * 0.48);
    const textW = widthMm - 1 - side - 1 - 1.5;
    // 관리번호가 오른쪽 칸에 한 줄로 들어가도록 글자 수에 맞춰 크기를 정한다(한글 1, 영문·숫자 0.6).
    const units = [...code].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 1 : 0.6), 0);
    const codeSize = Math.min(heightMm * 0.127, (textW - 0.5) / Math.max(units, 1));
    return (
      <div
        style={{
          width: `${widthMm}mm`,
          height: `${heightMm}mm`,
          display: "flex",
          alignItems: "center",
          gap: "1mm",
          padding: "0 1.5mm 0 1mm",
          boxSizing: "border-box",
          overflow: "hidden",
          background: "#fff",
          color: "#000",
          textAlign: "left",
        }}
      >
        {src ? (
          <img
            src={src}
            alt=""
            style={{ width: `${side}mm`, height: `${side}mm`, imageRendering: "pixelated" }}
          />
        ) : (
          <div style={{ width: `${side}mm`, height: `${side}mm` }} />
        )}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            height: `${heightMm * 0.7}mm`,
            display: "flex",
            flexDirection: "column",
            justifyContent: showLocation && location ? "space-between" : "center",
          }}
        >
          <div
            style={{
              fontFamily: "ui-monospace, Consolas, monospace",
              fontWeight: 700,
              fontSize: `${codeSize}mm`,
              lineHeight: 1.2,
              whiteSpace: "nowrap",
            }}
          >
            {code}
          </div>
          {showLocation && location ? (
            <div
              style={{
                fontSize: `${locMm}mm`,
                lineHeight: 1.3,
                wordBreak: "keep-all",
                overflowWrap: "anywhere",
                display: "-webkit-box",
                WebkitLineClamp: 3,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {location}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        width: `${widthMm}mm`,
        height: `${heightMm}mm`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: `${gap}mm`,
        padding: `${pad}mm`,
        boxSizing: "border-box",
        overflow: "hidden",
        background: "#fff",
        textAlign: "center",
      }}
    >
      {src ? (
        // pixelated: 축소 시 모서리가 회색으로 뭉개져 흐리게 인쇄되는 것을 막아 모듈 경계를 또렷하게 유지
        <img
          src={src}
          alt=""
          style={{ width: `${qr}mm`, height: `${qr}mm`, imageRendering: "pixelated" }}
        />
      ) : (
        <div style={{ width: `${qr}mm`, height: `${qr}mm` }} />
      )}
      <div
        style={{
          fontFamily: "ui-monospace, monospace",
          fontWeight: 700,
          fontSize: `${codeMm}mm`,
          lineHeight: 1.15,
          color: "#000",
          maxWidth: "100%",
          overflowWrap: "anywhere",
        }}
      >
        {code}
      </div>
      {showLocation && location ? (
        <div
          style={{
            fontSize: `${locMm}mm`,
            lineHeight: 1.2,
            // 열전사/감열 프린터는 회색을 점 패턴(디더링)으로 흉내 내 흐리게 찍히므로 순수 검정을 쓴다
            color: "#000",
            maxWidth: "100%",
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {location}
        </div>
      ) : null}
    </div>
  );
}
