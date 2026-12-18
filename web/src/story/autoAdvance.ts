/**
 * Story auto-advance timer (pure logic, fake-timer friendly).
 *
 * Behaviour (phase-3 spec):
 * - each card gets `durationMs` (~5s) before advancing;
 * - pause reasons are collected — auto-advance runs only with no reasons:
 *     "user"           visible pause/play button
 *     "hold"           press-and-hold on a tap zone
 *     "hidden"         tab/document hidden
 *     "reduced-motion" prefers-reduced-motion: set once, never removed →
 *                      the story never auto-advances (play button hidden)
 *     "end"            reached the last card; cleared by manual navigation
 * - pause freezes the remaining time, resume continues from it;
 * - restart() resets the countdown (called when the card changes).
 *
 * Uses a 100ms interval so tests can drive it with vi.useFakeTimers()
 * without depending on the wall clock.
 */

export type PauseReason =
  | "user"
  | "hold"
  | "hidden"
  | "reduced-motion"
  | "end";

const TICK_MS = 100;

export interface StoryTimerOptions {
  /** Auto-advance duration per card (spec: ~5s). */
  durationMs?: number;
  /** Reasons the timer starts paused with (e.g. reduced motion). */
  paused?: readonly PauseReason[];
}

export class StoryTimer {
  private readonly onAdvance: () => void;
  private readonly durationMs: number;
  private readonly reasons = new Set<PauseReason>();
  private remaining: number;
  private handle: ReturnType<typeof setInterval> | null = null;
  private started = false;

  constructor(onAdvance: () => void, options: StoryTimerOptions = {}) {
    this.onAdvance = onAdvance;
    this.durationMs = Math.max(TICK_MS, options.durationMs ?? 5000);
    this.remaining = this.durationMs;
    for (const reason of options.paused ?? []) this.reasons.add(reason);
  }

  /** True while at least one pause reason is active. */
  get paused(): boolean {
    return this.reasons.size > 0;
  }

  /** True while the countdown interval is ticking. */
  get isRunning(): boolean {
    return this.handle !== null;
  }

  /** Milliseconds left on the current card (0 when about to fire). */
  get remainingMs(): number {
    return this.remaining;
  }

  /** Active pause reasons, for tests and debugging. */
  get pauseReasons(): readonly PauseReason[] {
    return [...this.reasons];
  }

  /** Arm the timer (no-op until every pause reason is cleared). */
  start(): void {
    this.started = true;
    this.sync();
  }

  pause(reason: PauseReason): void {
    this.reasons.add(reason);
    this.sync();
  }

  resume(reason: PauseReason): void {
    this.reasons.delete(reason);
    this.sync();
  }

  /** Reset the countdown to a full duration (called on card change). */
  restart(): void {
    this.remaining = this.durationMs;
    this.sync();
  }

  /** Stop permanently (unmount). */
  dispose(): void {
    this.started = false;
    this.clear();
  }

  private sync(): void {
    const shouldRun = this.started && !this.paused;
    if (shouldRun && this.handle === null) {
      this.handle = setInterval(() => this.tick(), TICK_MS);
    } else if (!shouldRun && this.handle !== null) {
      this.clear();
    }
  }

  private clear(): void {
    if (this.handle !== null) {
      clearInterval(this.handle);
      this.handle = null;
    }
  }

  private tick(): void {
    this.remaining -= TICK_MS;
    if (this.remaining > 0) return;
    this.remaining = this.durationMs;
    this.onAdvance();
  }
}

/** Reduced motion: the timer starts paused and is never resumed. */
export function initialPauseReasons(
  prefersReducedMotion: boolean,
): readonly PauseReason[] {
  return prefersReducedMotion ? (["reduced-motion"] as const) : [];
}
