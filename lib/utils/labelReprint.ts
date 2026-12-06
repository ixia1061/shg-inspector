import type { LabelReprintReason } from "@/types/database.types";

/** QR 라벨 재출력 필요 사유 표기. */
export const LABEL_REPRINT_REASON_LABEL: Record<LabelReprintReason, string> = {
  code_changed: "관리번호 변경",
  damaged: "라벨 훼손",
  replaced: "소화기 교체",
  other: "기타",
};

/** 관리자가 수동으로 표시할 수 있는 사유(관리번호 변경은 트리거가 자동으로 표시한다). */
export const MANUAL_LABEL_REPRINT_REASONS: { value: LabelReprintReason; label: string }[] = [
  { value: "replaced", label: LABEL_REPRINT_REASON_LABEL.replaced },
  { value: "damaged", label: LABEL_REPRINT_REASON_LABEL.damaged },
  { value: "other", label: LABEL_REPRINT_REASON_LABEL.other },
];

/** 점검 저장 시 서버에 보내는 라벨 처리: report=훼손/재출력 필요 표시, confirm=새 라벨 부착 확인 */
export type LabelAction = "report" | "confirm";
