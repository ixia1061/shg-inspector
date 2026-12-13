import type { ExtinguisherOverview } from "@/types/domain";

/**
 * TEST QR. 신규 가입자가 실제 점검 기록을 남기지 않고 스캔·점검 흐름을 익히는 용도.
 * 실제 관리번호는 항상 "파트-건물-층(차)-번호" 형식이라 이 값과 겹치지 않는다.
 */
export const PRACTICE_CODE = "TEST-QR";

export const PRACTICE_LABEL_NOTE = "점검 기록이 남지 않습니다";

/** 연습 화면에 보여줄 가짜 소화기. DB에는 존재하지 않는다. */
export const PRACTICE_EXTINGUISHER = {
  id: "practice",
  asset_code: PRACTICE_CODE,
  location_type: "BUILDING",
  building_no: 1,
  building_name: "연습 건물",
  floor_name: "1층",
  install_note: "TEST 소화기",
  extinguisher_type_name: "분말소화기",
  capacity: "3.3kg",
  lifecycle_status: "normal",
  manufacture_date: "2025-01-01",
  serial_no: null,
  last_inspected_at: null,
} as unknown as ExtinguisherOverview;
