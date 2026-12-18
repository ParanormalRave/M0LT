import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoryTimer, initialPauseReasons } from "./autoAdvance";

describe("StoryTimer — auto-advance with fake timers", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does nothing until start()", () => {
    const onAdvance = vi.fn();
    const timer = new StoryTimer(onAdvance);
    expect(timer.isRunning).toBe(false);
    vi.advanceTimersByTime(20_000);
    expect(onAdvance).not.toHaveBeenCalled();
  });

  it("advances after ~5s", () => {
    const onAdvance = vi.fn();
    const timer = new StoryTimer(onAdvance);
    timer.start();

    vi.advanceTimersByTime(4900);
    expect(onAdvance).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(onAdvance).toHaveBeenCalledTimes(1);

    // The countdown re-arms for the next card.
    vi.advanceTimersByTime(5000);
    expect(onAdvance).toHaveBeenCalledTimes(2);
  });

  it("honours a custom duration", () => {
    const onAdvance = vi.fn();
    const timer = new StoryTimer(onAdvance, { durationMs: 1200 });
    timer.start();
    vi.advanceTimersByTime(1200);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it("pausing freezes the remaining time (hold-to-pause)", () => {
    const onAdvance = vi.fn();
    const timer = new StoryTimer(onAdvance);
    timer.start();

    vi.advanceTimersByTime(2000);
    timer.pause("hold");
    expect(timer.remainingMs).toBe(3000);

    vi.advanceTimersByTime(60_000);
    expect(onAdvance).not.toHaveBeenCalled();
    expect(timer.isRunning).toBe(false);

    timer.resume("hold");
    expect(timer.isRunning).toBe(true);
    vi.advanceTimersByTime(2900);
    expect(onAdvance).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it("stays paused while ANY reason is active, runs when all clear", () => {
    const onAdvance = vi.fn();
    const timer = new StoryTimer(onAdvance);
    timer.start();

    timer.pause("user");
    timer.pause("hidden");
    vi.advanceTimersByTime(10_000);

    timer.resume("user");
    vi.advanceTimersByTime(10_000);
    expect(onAdvance).not.toHaveBeenCalled(); // "hidden" still active

    timer.resume("hidden");
    vi.advanceTimersByTime(5000);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it("restart() resets the countdown (card changed)", () => {
    const onAdvance = vi.fn();
    const timer = new StoryTimer(onAdvance);
    timer.start();

    vi.advanceTimersByTime(4000);
    timer.restart();
    expect(timer.remainingMs).toBe(5000);

    vi.advanceTimersByTime(4900);
    expect(onAdvance).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it("dispose() stops the countdown permanently", () => {
    const onAdvance = vi.fn();
    const timer = new StoryTimer(onAdvance);
    timer.start();
    timer.dispose();
    vi.advanceTimersByTime(20_000);
    expect(onAdvance).not.toHaveBeenCalled();
    expect(timer.isRunning).toBe(false);
  });

  it("reduced motion: starts paused and NEVER auto-advances", () => {
    const onAdvance = vi.fn();
    const timer = new StoryTimer(onAdvance, {
      paused: initialPauseReasons(true),
    });
    timer.start();

    vi.advanceTimersByTime(600_000);
    expect(onAdvance).not.toHaveBeenCalled();
    expect(timer.paused).toBe(true);
    expect(timer.pauseReasons).toContain("reduced-motion");
    expect(timer.isRunning).toBe(false);
  });

  it("normal motion: no initial pause reasons", () => {
    const timer = new StoryTimer(() => {}, {
      paused: initialPauseReasons(false),
    });
    expect(timer.paused).toBe(false);
    timer.start();
    expect(timer.isRunning).toBe(true);
  });
});
