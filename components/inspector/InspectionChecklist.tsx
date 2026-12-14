"use client";

/* eslint-disable @next/next/no-img-element */

import { Camera, CheckCircle2, Download, QrCode, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { formatKstDate } from "@/lib/utils/datetime";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { INSPECTION_CHECK_ITEMS, type InspectionCheckKey } from "@/lib/utils/inspection";
import {
  LABEL_REPRINT_REASON_LABEL,
  type LabelAction,
} from "@/lib/utils/labelReprint";
import { LIFECYCLE_STATUS_LABEL } from "@/lib/utils/lifecycle";
import { formatShortLocation } from "@/lib/utils/location";
import { friendlyErrorMessage } from "@/lib/utils/supabaseError";
import { watermarkImage } from "@/lib/utils/watermark";
import { trimExtinguisherPhotosAction } from "@/app/actions/photoActions";
import { enqueueInspection } from "@/lib/offline/outbox";
import { flushOutbox } from "@/lib/offline/syncEngine";
import { createClient } from "@/lib/supabase/client";
import { computeOverallResult } from "@/lib/validations/inspection.schema";
import type { LabelReprintReason } from "@/types/database.types";
import type { ExtinguisherOverview } from "@/types/domain";

type ChecklistValues = Record<InspectionCheckKey, boolean> & { memo: string };

interface StampedPhoto {
  file: File;
  previewUrl: string;
}

/** 값은 "정상 여부". 화면의 체크박스는 반대로 "불량"을 표시하며, 처음에는 모두 비어 있다. */
const ALL_OK = Object.fromEntries(
  INSPECTION_CHECK_ITEMS.map((item) => [item.key, true])
) as Record<InspectionCheckKey, boolean>;

/** 점검 1회당 첨부 가능한 사진 수 (전·후 사진 등) */
const MAX_INSPECTION_PHOTOS = 5;

export function InspectionChecklist({
  extinguisher,
  scannedCode,
  practice = false,
}: {
  extinguisher: ExtinguisherOverview;
  /** 점검자가 실제로 스캔한 관리번호(관리자 직접 점검이면 없음) — 옛 라벨 스캔 구분·새 라벨 자동 확인에 쓴다 */
  scannedCode?: string;
  /** TEST QR: 화면은 같지만 서버에도 오프라인 큐에도 저장하지 않는다 */
  practice?: boolean;
}) {
  const [submitting, setSubmitting] = useState(false);
  // 이 소화기의 QR 라벨 재출력 필요 사유(온라인일 때만 조회, 실패하면 안내 없이 그대로 진행)
  const [reprintReason, setReprintReason] = useState<LabelReprintReason | null>(null);
  // 점검자가 라벨 상태를 표시했는지: 표시 전이면 "훼손/재출력 필요", 표시된 상태면 "새 라벨 부착 확인"
  const [labelChecked, setLabelChecked] = useState(false);
  const [photos, setPhotos] = useState<StampedPhoto[]>([]);
  const [processingPhotos, setProcessingPhotos] = useState(false);
  // 페이지 이동 대신 이 화면 안에서 완료 상태로 전환한다.
  // (개발/터널 환경에서 라우터 전환이 멈추는 문제 + 오프라인에서 완료 페이지 이동 실패 문제 방지)
  const [completed, setCompleted] = useState<"normal" | "abnormal" | null>(null);

  // 숨긴 파일 입력을 카메라 버튼으로 트리거하기 위한 참조
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 언마운트 시 미리보기 URL 해제를 위한 최신 상태 참조
  const photosRef = useRef<StampedPhoto[]>([]);
  photosRef.current = photos;
  useEffect(() => {
    return () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.previewUrl));
  }, []);

  useEffect(() => {
    if (practice || !navigator.onLine) return;
    let cancelled = false;
    createClient()
      .from("extinguishers")
      .select("label_reprint_reason")
      .eq("id", extinguisher.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setReprintReason(data?.label_reprint_reason ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [extinguisher.id, practice]);

  // 옛 관리번호의 QR을 스캔했다면(이동·번호 변경 전 라벨) 새 라벨로 교체해야 한다는 안내를 띄운다.
  const scannedOldLabel = !!scannedCode && scannedCode !== extinguisher.asset_code;

  const { register, handleSubmit, watch, setValue } = useForm<ChecklistValues>({
    defaultValues: { ...ALL_OK, memo: "" },
  });

  const values = watch();

  async function handlePhotosSelected(files: File[]) {
    if (!files.length) return;
    // 기존 사진을 유지하고 새로 찍은 사진을 "추가"한다 (전·후 사진). 최대 장수까지만.
    const room = MAX_INSPECTION_PHOTOS - photos.length;
    if (room <= 0) {
      toast.warning(`사진은 최대 ${MAX_INSPECTION_PHOTOS}장까지 첨부할 수 있습니다`);
      return;
    }
    const use = files.slice(0, room);
    if (files.length > room) {
      toast.warning(`사진은 최대 ${MAX_INSPECTION_PHOTOS}장까지 첨부할 수 있습니다`, {
        description: `${use.length}장만 추가했습니다.`,
      });
    }
    setProcessingPhotos(true);
    try {
      // 사진 하단에 관리번호 워터마크를 새긴다
      const stampLines = [extinguisher.asset_code];
      const stamped = await Promise.all(use.map((f) => watermarkImage(f, stampLines)));
      const added = stamped.map((file) => ({ file, previewUrl: URL.createObjectURL(file) }));
      setPhotos((prev) => [...prev, ...added]);
    } finally {
      setProcessingPhotos(false);
    }
  }

  /** 첨부한 사진 한 장을 제거한다. */
  function removePhoto(index: number) {
    setPhotos((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  }

  /** 워터마크가 새겨진 사진을 휴대폰에 저장 (iOS: 공유 시트 → '이미지 저장') */
  async function savePhotosToDevice() {
    const files = photos.map((p) => p.file);
    if (typeof navigator.canShare === "function" && navigator.canShare({ files })) {
      try {
        await navigator.share({ files });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return; // 사용자가 취소
      }
    }
    // 공유 미지원 브라우저: 개별 다운로드로 폴백
    for (const photo of photos) {
      const a = document.createElement("a");
      a.href = photo.previewUrl;
      a.download = photo.file.name;
      a.click();
    }
  }

  async function onSubmit(values: ChecklistValues) {
    setSubmitting(true);
    const checks = Object.fromEntries(
      INSPECTION_CHECK_ITEMS.map((item) => [item.key, values[item.key]])
    ) as Record<InspectionCheckKey, boolean>;
    const overall_result = computeOverallResult(checks);
    const inspected_at = new Date().toISOString();

    // 관리번호 변경(code_changed)은 새 번호 스캔으로 자동 해제되므로 체크 대상이 아니다.
    // 표시가 없으면 체크=훼손 표시(report), 다른 사유로 표시돼 있으면 체크=새 라벨 부착 확인(confirm).
    const label_action: LabelAction | null =
      labelChecked && reprintReason !== "code_changed"
        ? reprintReason
          ? "confirm"
          : "report"
        : null;
    const scanned_code = scannedCode ?? null;

    if (practice) {
      setCompleted(overall_result);
      setSubmitting(false);
      return;
    }

    try {
      if (navigator.onLine) {
        const supabase = createClient();
        const photoPaths: string[] = [];

        for (const photo of photos) {
          const path = `${extinguisher.id}/${Date.now()}-${photo.file.name}`;
          const { error: uploadError } = await supabase.storage
            .from("inspection-photos")
            .upload(path, photo.file, { upsert: true });
          if (uploadError) throw uploadError;
          photoPaths.push(path);
        }

        const { error } = await supabase.rpc("fn_submit_inspection", {
          p_payload: {
            extinguisher_id: extinguisher.id,
            ...checks,
            overall_result,
            memo: values.memo || null,
            inspected_at,
            photo_paths: photoPaths,
            label_action,
            scanned_code,
          },
        });
        if (error) throw error;

        // 소화기당 최신 5장만 유지 (서버 용량 관리) — 실패해도 점검 저장에는 영향 없음
        if (photoPaths.length > 0) {
          void trimExtinguisherPhotosAction(extinguisher.id).catch(() => {});
        }
      } else {
        await enqueueInspection({
          extinguisher_id: extinguisher.id,
          ...checks,
          overall_result,
          memo: values.memo || null,
          inspected_at,
          photos: photos.map((p) => ({ blob: p.file, fileName: p.file.name })),
          label_action,
          scanned_code,
        });
      }

      setCompleted(overall_result);
      void flushOutbox();
    } catch (err) {
      toast.error("점검 저장에 실패했습니다", {
        description: friendlyErrorMessage(err),
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (completed) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-4 text-center">
        {completed === "abnormal" ? (
          <TriangleAlert className="text-destructive size-20" />
        ) : (
          <CheckCircle2 className="size-20 text-green-600" />
        )}
        <div>
          <h1 className="text-2xl font-bold">
            {practice
              ? "연습 점검을 마쳤습니다"
              : completed === "abnormal"
                ? "이상사항이 기록되었습니다"
                : "점검이 완료되었습니다"}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {practice
              ? `${completed === "abnormal" ? "이상" : "정상"} 점검 연습 · 실제 기록은 남지 않았습니다`
              : `${extinguisher.asset_code} · 수고하셨습니다`}
          </p>
        </div>
        <Button
          size="lg"
          className="h-14 w-full max-w-xs text-lg"
          nativeButton={false}
          render={<Link href="/scan" />}
        >
          다음 소화기 스캔
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-1 flex-col gap-3 p-3">
      {practice && (
        <p className="rounded-lg border border-blue-300 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-100">
          <b>연습 모드</b> — 자유롭게 눌러 보세요. 점검 내용과 사진은 저장되지 않습니다.
        </p>
      )}

      <div className="rounded-lg border p-3">
        <div className="flex items-start justify-between gap-2">
          <p className="text-lg font-bold">{extinguisher.asset_code}</p>
          {/* 가끔 쓰는 항목이라 상단 구석에 작게 둔다 */}
          {reprintReason !== "code_changed" && (
            <label className="text-muted-foreground flex shrink-0 cursor-pointer items-center gap-1.5 text-xs">
              <Checkbox
                checked={labelChecked}
                onCheckedChange={(checked) => setLabelChecked(checked === true)}
              />
              {reprintReason ? "새 라벨 부착됨" : "QR 라벨 훼손·재출력 필요"}
            </label>
          )}
        </div>
        <p className="text-muted-foreground text-sm">{formatShortLocation(extinguisher)}</p>
        <p className="text-muted-foreground mt-1 text-sm">
          {extinguisher.extinguisher_type_name}
          {extinguisher.capacity ? ` (${extinguisher.capacity})` : ""} ·{" "}
          {LIFECYCLE_STATUS_LABEL[extinguisher.lifecycle_status]}
        </p>
        <p className="text-muted-foreground text-sm">
          제조일 {extinguisher.manufacture_date}
          {extinguisher.serial_no ? ` · 제조번호 ${extinguisher.serial_no}` : ""}
        </p>
        <p className="text-muted-foreground text-sm">
          최근 점검:{" "}
          {extinguisher.last_inspected_at
            ? formatKstDate(extinguisher.last_inspected_at)
            : "이력 없음"}
        </p>
      </div>

      {(reprintReason || scannedOldLabel) && (
        <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          <QrCode className="mt-0.5 size-5 shrink-0" />
          <div className="flex flex-col gap-1">
            {scannedOldLabel ? (
              <p>
                <b>옛 관리번호({scannedCode})의 라벨입니다.</b> 현재 관리번호는{" "}
                <b>{extinguisher.asset_code}</b>이니 새 라벨로 교체해 주세요.
              </p>
            ) : null}
            {reprintReason ? (
              <p>
                이 소화기는 <b>QR 라벨 재출력 대상</b>입니다({LABEL_REPRINT_REASON_LABEL[reprintReason]}).
                {reprintReason === "code_changed"
                  ? " 새 관리번호가 찍힌 새 라벨을 붙인 뒤 스캔하면 자동으로 해제됩니다."
                  : " 새 라벨이 이미 붙어 있다면 위의 '새 라벨 부착됨'을 체크해 주세요."}
              </p>
            ) : null}
          </div>
        </div>
      )}

      <FieldGroup className="gap-3">
        <p className="text-muted-foreground text-sm">불량인 항목만 체크하세요.</p>
        {/* 왼쪽 열을 위에서 아래로 채운 뒤 오른쪽 열(손잡이상태부터) — 한 화면에 다 보이게 2열 */}
        <div className="grid grid-flow-col grid-cols-2 grid-rows-3 gap-x-3 gap-y-3">
          {INSPECTION_CHECK_ITEMS.map(({ key, label }) => (
            <Field key={key} orientation="horizontal">
              <Checkbox
                id={key}
                className="size-6"
                checked={!values[key]}
                onCheckedChange={(checked) => setValue(key, checked !== true)}
              />
              <FieldLabel htmlFor={key} className="text-base">
                {label}
              </FieldLabel>
            </Field>
          ))}
        </div>
        <Field>
          <FieldLabel htmlFor="memo">불량 상세내용 (선택)</FieldLabel>
          <Textarea id="memo" rows={2} placeholder="불량사항 입력이 필요시 입력하세요" {...register("memo")} />
        </Field>
        <Field>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={photos.length > 0 ? "사진 추가 촬영" : "사진촬영"}
              disabled={photos.length >= MAX_INSPECTION_PHOTOS || processingPhotos}
              onClick={() => fileInputRef.current?.click()}
            >
              <Camera className="size-4" />
            </Button>
            <FieldLabel htmlFor="photos" className="mb-0">
              사진촬영 (선택, 최대 {MAX_INSPECTION_PHOTOS}장 · 전·후 촬영){" "}
              {photos.length > 0 ? `— ${photos.length}/${MAX_INSPECTION_PHOTOS}` : ""}
            </FieldLabel>
          </div>
          {/* 실제 파일 입력은 숨기고, 위 카메라 버튼으로 촬영을 연다 */}
          <input
            id="photos"
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="sr-only"
            disabled={photos.length >= MAX_INSPECTION_PHOTOS}
            onChange={(e) => {
              // 같은 카메라로 다시 찍어도 onChange가 다시 발생하도록 입력값을 비운다(누적 촬영).
              void handlePhotosSelected(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          {processingPhotos && (
            <p className="text-muted-foreground text-xs">사진에 관리번호를 새기는 중...</p>
          )}
          {photos.length > 0 && !processingPhotos && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-2">
                {photos.map((photo, index) => (
                  <div key={photo.previewUrl} className="relative">
                    <img
                      src={photo.previewUrl}
                      alt="점검 사진 미리보기"
                      className="size-20 rounded-md border object-cover"
                    />
                    <button
                      type="button"
                      aria-label="사진 삭제"
                      onClick={() => removePhoto(index)}
                      className="bg-destructive text-destructive-foreground absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full shadow"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <p className="text-muted-foreground text-xs">
                버튼을 다시 눌러 사진을 추가로 촬영할 수 있습니다(조치 전·후). 잘못 찍은 사진은
                우측 상단 ✕로 삭제하세요.
              </p>
              <Button type="button" variant="outline" size="sm" onClick={savePhotosToDevice}>
                <Download className="size-4" /> 휴대폰에 저장
              </Button>
              <p className="text-muted-foreground text-xs">
                iPhone은 공유 메뉴에서 &quot;이미지 저장&quot;, Android는 공유 대상에서 갤러리(사진)를
                선택하면 저장됩니다.
              </p>
            </div>
          )}
        </Field>
      </FieldGroup>

      <Button
        type="submit"
        size="lg"
        className="mt-auto mb-10 size-24 shrink-0 self-center rounded-full bg-green-600 text-lg font-bold text-white shadow-md hover:bg-green-700"
        disabled={submitting || processingPhotos}
      >
        {submitting ? "저장 중..." : "점검완료"}
      </Button>
    </form>
  );
}
