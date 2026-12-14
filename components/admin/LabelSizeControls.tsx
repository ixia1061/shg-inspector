"use client";

import { useEffect, useState } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface LabelSize {
  widthMm: number;
  heightMm: number;
  showLocation: boolean;
  layout: LabelLayout;
}

/** vertical: QR 위·글씨 아래 / horizontal: QR 왼쪽·글씨 오른쪽 */
export type LabelLayout = "vertical" | "horizontal";

const LAYOUTS: { value: LabelLayout; label: string }[] = [
  { value: "vertical", label: "세로형" },
  { value: "horizontal", label: "가로형" },
];

export const DEFAULT_LABEL_SIZE: LabelSize = { widthMm: 50, heightMm: 30, showLocation: true, layout: "vertical" };

// 마지막으로 고른 라벨 설정을 이 브라우저에 기억한다(다른 탭에 갔다 와도 유지).
const STORAGE_KEY = "qr-label-size-v1";
const DEFAULT_KEY = "50x30";

// 라벨(스티커) 크기 프리셋. 값은 mm. Zebra 등 라벨 프린터의 실제 규격에 맞춘다.
const SIZE_PRESETS = [
  { value: "50x30", label: "50 × 30 mm", w: 50, h: 30 },
  { value: "40x40", label: "40 × 40 mm (정사각)", w: 40, h: 40 },
  { value: "40x30", label: "40 × 30 mm", w: 40, h: 30 },
  { value: "60x40", label: "60 × 40 mm", w: 60, h: 40 },
  { value: "30x30", label: "30 × 30 mm (정사각)", w: 30, h: 30 },
  { value: "30x20", label: "30 × 20 mm", w: 30, h: 20 },
  { value: "custom", label: "직접 지정", w: 0, h: 0 },
];

/** 라벨 크기/위치표시 옵션 컨트롤. 값이 바뀔 때마다 onChange로 알린다(QR 라벨 인쇄 공용). */
export function LabelSizeControls({
  onChange,
  extra,
}: {
  onChange: (v: LabelSize) => void;
  /** "위치 표시" 옆에 붙이는 화면별 추가 옵션 */
  extra?: React.ReactNode;
}) {
  const [sizeKey, setSizeKey] = useState(DEFAULT_KEY);
  const [customW, setCustomW] = useState(50);
  const [customH, setCustomH] = useState(30);
  const [showLocation, setShowLocation] = useState(true);
  const [layout, setLayout] = useState<LabelLayout>("vertical");
  // 저장된 값을 불러오기 전에 기본값으로 덮어쓰지 않도록, 불러온 뒤에만 저장한다.
  const [loaded, setLoaded] = useState(false);

  // 서버 렌더와 맞추려고 마운트 후에 저장값을 읽는다.
  useEffect(() => {
    const restore = () => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const v = JSON.parse(raw) as {
            sizeKey?: string;
            customW?: number;
            customH?: number;
            showLocation?: boolean;
            layout?: string;
          };
          if (v.sizeKey && SIZE_PRESETS.some((p) => p.value === v.sizeKey)) setSizeKey(v.sizeKey);
          if (Number.isFinite(v.customW) && v.customW! > 0) setCustomW(v.customW!);
          if (Number.isFinite(v.customH) && v.customH! > 0) setCustomH(v.customH!);
          if (typeof v.showLocation === "boolean") setShowLocation(v.showLocation);
          if (v.layout === "vertical" || v.layout === "horizontal") setLayout(v.layout);
        }
      } catch {
        // 저장소를 못 읽어도(사생활 보호 모드 등) 기본값으로 계속 동작한다.
      }
      setLoaded(true);
    };
    restore();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ sizeKey, customW, customH, showLocation, layout })
      );
    } catch {
      // 저장 실패는 무시 — 이번 화면에서는 선택값이 그대로 적용된다.
    }
  }, [loaded, sizeKey, customW, customH, showLocation, layout]);

  const preset = SIZE_PRESETS.find((p) => p.value === sizeKey) ?? SIZE_PRESETS[0];
  const widthMm = sizeKey === "custom" ? customW : preset.w;
  const heightMm = sizeKey === "custom" ? customH : preset.h;

  useEffect(() => {
    onChange({ widthMm, heightMm, showLocation, layout });
  }, [widthMm, heightMm, showLocation, layout, onChange]);

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 p-2">
      <span className="text-muted-foreground text-sm">라벨 크기</span>
      <Select items={SIZE_PRESETS} value={sizeKey} onValueChange={(v) => setSizeKey(v ?? DEFAULT_KEY)}>
        <SelectTrigger className="w-32">
          <SelectValue placeholder="라벨 크기" />
        </SelectTrigger>
        <SelectContent>
          {SIZE_PRESETS.map((p) => (
            <SelectItem key={p.value} value={p.value}>
              {p.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {sizeKey === "custom" && (
        <div className="flex items-center gap-1">
          <Input
            type="number"
            min={10}
            value={customW}
            onChange={(e) => setCustomW(Number(e.target.value) || 0)}
            className="w-20"
            aria-label="라벨 가로(mm)"
          />
          <span className="text-sm">×</span>
          <Input
            type="number"
            min={10}
            value={customH}
            onChange={(e) => setCustomH(Number(e.target.value) || 0)}
            className="w-20"
            aria-label="라벨 세로(mm)"
          />
          <span className="text-muted-foreground text-sm">mm</span>
        </div>
      )}
      <div className="flex overflow-hidden rounded-md border" role="group" aria-label="라벨 배치">
        {LAYOUTS.map((l) => (
          <button
            key={l.value}
            type="button"
            aria-pressed={layout === l.value}
            onClick={() => setLayout(l.value)}
            className={`h-8 px-2.5 text-sm ${
              layout === l.value ? "bg-primary text-primary-foreground" : "bg-background hover:bg-accent"
            }`}
          >
            {l.label}
          </button>
        ))}
      </div>
      <label className="flex cursor-pointer items-center gap-1.5 text-sm">
        <Checkbox checked={showLocation} onCheckedChange={(c) => setShowLocation(c === true)} />
        위치 표시
      </label>
      {extra}
      <span className="text-muted-foreground ml-auto text-xs">
        현재 {widthMm}×{heightMm}mm · 한 장에 하나씩 출력
      </span>
    </div>
  );
}
