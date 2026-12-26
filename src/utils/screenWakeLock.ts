/**
 * The parts of the Screen Wake Lock API used here. The DOM typings of the
 * TypeScript version this project builds with predate the API.
 */
interface WakeLockSentinelLike {
  readonly released: boolean;
  release(): Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request(type: "screen"): Promise<WakeLockSentinelLike>;
  };
}

/**
 * Keeps the screen on while a timer is showing, so the phone does not dim and
 * lock in the middle of a timed hold or a circuit interval.
 *
 * Uses the Screen Wake Lock API (desktop, Android WebView 84+, iOS 16.4+).
 * Where the API is missing or the request is refused, it does nothing and the
 * screen sleeps as usual. The system drops the lock whenever Obsidian goes to
 * the background, so it is requested again when Obsidian comes back while the
 * timer still holds it.
 */
export class ScreenWakeLock {
  private readonly el: HTMLElement;
  private doc: Document | null = null;
  private sentinel: WakeLockSentinelLike | null = null;
  private requesting = false;
  private held = false;

  /** `el` is the timer's element; its window is the one kept awake. */
  constructor(el: HTMLElement) {
    this.el = el;
  }

  /** Keeps the screen on until `release()`. Calling it again changes nothing. */
  acquire(): void {
    if (this.held) return;
    this.held = true;
    this.doc = this.el.doc;
    this.doc.addEventListener("visibilitychange", this.onVisibilityChange);
    void this.request();
  }

  /** Lets the screen sleep again. Calling it again changes nothing. */
  release(): void {
    if (!this.held) return;
    this.held = false;
    this.doc?.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.doc = null;
    const sentinel = this.sentinel;
    this.sentinel = null;
    if (sentinel) void this.releaseSentinel(sentinel);
  }

  private readonly onVisibilityChange = (): void => {
    if (this.doc?.visibilityState === "visible") void this.request();
  };

  private async request(): Promise<void> {
    const doc = this.doc;
    if (!this.held || this.requesting || !doc) return;
    if (this.sentinel && !this.sentinel.released) return;
    // A hidden page cannot take the lock; the next visibility change retries.
    if (doc.visibilityState !== "visible") return;
    const wakeLock = (doc.defaultView?.navigator as NavigatorWithWakeLock | undefined)
      ?.wakeLock;
    if (!wakeLock) return;

    this.requesting = true;
    try {
      const sentinel = await wakeLock.request("screen");
      // The timer may have closed while the request was pending.
      if (this.held) {
        this.sentinel = sentinel;
      } else {
        await this.releaseSentinel(sentinel);
      }
    } catch (error) {
      console.debug("Workout Journal: the screen cannot be kept on.", error);
    } finally {
      this.requesting = false;
    }
  }

  private async releaseSentinel(sentinel: WakeLockSentinelLike): Promise<void> {
    if (sentinel.released) return;
    try {
      await sentinel.release();
    } catch (error) {
      console.debug("Workout Journal: releasing the screen wake lock failed.", error);
    }
  }
}
