import Dexie, { type Table } from "dexie";

import type { LabelAction } from "@/lib/utils/labelReprint";
import type { ExtinguisherOverview, InspectionResult } from "@/types/domain";

export interface OutboxPhoto {
  blob: Blob;
  fileName: string;
}

export interface OutboxInspection {
  /** 클라이언트에서 생성하는 UUID. 동기화 중복 제출을 막는 멱등키로도 쓰인다. */
  localId: string;
  extinguisher_id: string;
  agent_discharge_ok: boolean;
  agent_caking_ok: boolean;
  gauge_ok: boolean;
  handle_ok: boolean;
  hose_ok: boolean;
  /** 2026-12-14에 없앤 항목. 옛 앱이 쌓아 둔 큐에만 있다. */
  hose_holder_ok?: boolean;
  etc_ok: boolean;
  overall_result: InspectionResult;
  memo: string | null;
  inspected_at: string;
  photos: OutboxPhoto[];
  /** QR 라벨 처리(훼손 표시/새 라벨 확인)와 스캔한 코드 — 구버전 큐 항목에는 없다 */
  label_action?: LabelAction | null;
  scanned_code?: string | null;
  status: "pending" | "syncing" | "failed";
  retryCount: number;
  lastError?: string;
  createdAt: string;
}

class OfflineDB extends Dexie {
  // QR 스캔 시 오프라인이어도 최근 조회한 소화기 정보를 보여주기 위한 캐시
  extinguisherCache!: Table<ExtinguisherOverview, string>;
  // 오프라인 상태에서 제출된 점검을 순서대로 재전송하기 위한 Outbox
  outbox!: Table<OutboxInspection, string>;

  constructor() {
    super("shg-inspector-offline");
    this.version(1).stores({
      extinguisherCache: "id, asset_code",
      outbox: "localId, status, createdAt",
    });
  }
}

export const offlineDB = new OfflineDB();
