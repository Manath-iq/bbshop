export type HapticKind = "tap" | "selection" | "success" | "error";

let lastTouch = -Infinity;

export function haptic(kind: HapticKind) {
  const app = window.Telegram?.WebApp;
  if (!app?.HapticFeedback || (app.isVersionAtLeast && !app.isVersionAtLeast("6.1"))) return;
  const now = performance.now();
  if (kind === "tap" || kind === "selection") {
    if (now - lastTouch < 60) return;
    lastTouch = now;
  }
  try {
    if (kind === "tap") app.HapticFeedback.impactOccurred?.("light");
    else if (kind === "selection") app.HapticFeedback.selectionChanged();
    else app.HapticFeedback.notificationOccurred?.(kind);
  } catch {
    // Unsupported clients must never block the interaction itself.
  }
}

export function installHaptics() {
  function click(event: MouseEvent) {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLElement>("button,a[href],summary");
    if (!control || control.matches(":disabled,[aria-disabled='true'],[aria-current='page']")) return;
    haptic(control.matches("[aria-pressed],.dock a") ? "selection" : "tap");
  }
  function change(event: Event) {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    if (event.target.matches("select:not(:disabled),input[type='radio']:not(:disabled),input[type='checkbox']:not(:disabled)")) haptic("selection");
  }
  document.addEventListener("click", click, true);
  document.addEventListener("change", change, true);
  return () => {
    document.removeEventListener("click", click, true);
    document.removeEventListener("change", change, true);
  };
}
