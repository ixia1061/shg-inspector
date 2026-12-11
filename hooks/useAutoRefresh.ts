"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const MIN_GAP_MS = 5_000;

/**
 * 서버 컴포넌트가 내려준 데이터를 화면이 열려 있는 동안 최신으로 유지한다.
 *
 * 점검현황처럼 "다른 기기에서 점검한 결과"를 바로 보여줘야 하는 화면용. 사이드바 prefetch와
 * `staleTimes` 때문에 클라이언트 라우터 캐시가 최대 5분 묵은 데이터를 보여주므로, 아래 시점에
 * `router.refresh()`로 서버 데이터를 다시 받는다(화면 상태·필터는 유지됨).
 * - 화면에 들어온 직후(캐시된 옛 화면이 먼저 보인 경우를 바로잡음)
 * - 탭/앱이 다시 보이거나 창이 포커스를 얻을 때
 * - 화면이 보이는 동안 주기적으로(`intervalMs`, 0이면 끔)
 * 연달아 호출돼도 5초 안에는 한 번만 갱신한다.
 */
export function useAutoRefresh(intervalMs = 30_000) {
  const router = useRouter();

  useEffect(() => {
    let last = 0;
    const refresh = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      const now = Date.now();
      if (now - last < MIN_GAP_MS) return;
      last = now;
      router.refresh();
    };

    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    const timer = intervalMs > 0 ? window.setInterval(refresh, intervalMs) : undefined;

    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      if (timer) window.clearInterval(timer);
    };
  }, [router, intervalMs]);
}
