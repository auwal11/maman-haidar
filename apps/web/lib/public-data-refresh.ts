export function subscribeToPublicDataRefresh(refresh: () => void, intervalMs = 10_000) {
  let lastRefreshAt = 0;
  const runIfVisible = () => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - lastRefreshAt < 1_500) return;
    lastRefreshAt = Date.now();
    refresh();
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') runIfVisible();
  };
  const timer = window.setInterval(runIfVisible, intervalMs);
  window.addEventListener('focus', runIfVisible);
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('focus', runIfVisible);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}
