/**
 * Keeps the screen on while playing (a locked screen = dropped connection).
 * Gotcha: the Wake Lock API only exists on HTTPS/localhost, so over plain
 * http://192.168.x.x it's unavailable; the APK (Capacitor keep-awake) will cover that.
 * @returns true if the lock is active.
 */
export async function keepScreenOn(): Promise<boolean> {
  if (!("wakeLock" in navigator)) return false;
  try {
    await navigator.wakeLock.request("screen");
    // The browser releases the lock whenever the page is hidden; re-take it on return.
    document.addEventListener("visibilitychange", reacquireOnVisible, { once: true });
    return true;
  } catch (err) {
    console.warn("No se pudo mantener la pantalla encendida:", err);
    return false;
  }
}

function reacquireOnVisible(): void {
  if (document.visibilityState === "visible") void keepScreenOn();
  else document.addEventListener("visibilitychange", reacquireOnVisible, { once: true });
}
