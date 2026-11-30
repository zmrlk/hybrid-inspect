export function watchDecisionDay() {
  let day = $state(new Date().toISOString().slice(0, 10));
  $effect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const now = new Date();
      day = now.toISOString().slice(0, 10);
      timer = setTimeout(refresh, now.setUTCHours(24, 0, 0, 0) - Date.now() + 1);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', refresh); };
  });
  return { get current() { return day; } };
}
