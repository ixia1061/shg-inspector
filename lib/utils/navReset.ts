/**
 * 사이드바(모바일 메뉴 포함)에서 **지금 보고 있는 메뉴를 다시 누르면** 그 화면을 처음 상태로 되돌리는 신호.
 *
 * 소화기 관리처럼 보던 단계를 주소에 `history.replaceState`로만 남기는 화면은,
 * 같은 메뉴를 다시 눌러도 Next 라우터가 컴포넌트를 새로 만들지 않아 상태가 그대로 남는다.
 * 그래서 링크를 누르는 쪽이 이 이벤트를 쏘고, 화면이 받아 스스로 초기화한다.
 */
export const NAV_RESET_EVENT = "admin-nav-reset";

export function requestNavReset(href: string) {
  window.dispatchEvent(new CustomEvent(NAV_RESET_EVENT, { detail: href }));
}
