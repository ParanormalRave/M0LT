/**
 * Makes a card fit any screen. It measures the words, then either stretches the big type to
 * fill spare height or shrinks it until nothing is cut off.
 *   --room    0 to 1, how far the tall letters are stretched
 *   --shrink  1 down to 0.45, the size of the big type
 *   --shrink-text  the same for reading text, which never gets too small to read
 */
import { useLayoutEffect, useRef, type RefObject } from "react";

const SMALLEST_TYPE = 0.45;
const SMALLEST_TEXT = 0.77;
const STEPS = 7;

/** Finds the largest value that still fits, by halving the range a few times. */
function largestThatFits(low: number, high: number, fitsAt: (value: number) => boolean): number {
  for (let step = 0; step < STEPS; step++) {
    const middle = (low + high) / 2;
    if (fitsAt(middle)) low = middle;
    else high = middle;
  }
  return low;
}

export function fitCard(card: HTMLElement) {
  const style = getComputedStyle(card);
  const available = card.clientHeight - Number.parseFloat(style.paddingTop) - Number.parseFloat(style.paddingBottom);
  const gap = Number.parseFloat(style.rowGap) || 0;
  const sideBySide = style.display === "grid";
  const parts = [...card.children] as HTMLElement[];

  /** True when every part fits in the height there is. */
  const fits = () => {
    const heights = parts.map((part) => part.offsetHeight);
    const needed = sideBySide ? Math.max(...heights) : heights.reduce((sum, height) => sum + height, gap * (heights.length - 1));
    return needed <= available + 1;
  };
  const apply = (room: number, shrink: number) => {
    card.style.setProperty("--room", String(room));
    card.style.setProperty("--shrink", String(shrink));
    card.style.setProperty("--shrink-text", String(Math.max(SMALLEST_TEXT, shrink)));
    return fits();
  };

  // Scrolling is the last resort, for when even the smallest type is too tall
  card.style.overflowY = "hidden";
  if (apply(1, 1)) return;
  if (apply(0, 1)) return void apply(largestThatFits(0, 1, (room) => apply(room, 1)), 1);
  if (!apply(0, largestThatFits(SMALLEST_TYPE, 1, (shrink) => apply(0, shrink)))) card.style.overflowY = "auto";
}

/** Fits the card now and again whenever the screen, the fonts or the words change. */
export function useFitCard(changesWith: unknown): RefObject<HTMLElement | null> {
  const card = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = card.current;
    if (!element) return;
    let request = 0;
    const refit = () => {
      cancelAnimationFrame(request);
      // Wait a frame so the big words have measured their new width first
      request = requestAnimationFrame(() => fitCard(element));
    };
    fitCard(element);
    void document.fonts.ready.then(refit);
    const observer = new ResizeObserver(refit);
    observer.observe(element);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
    };
  }, [changesWith]);
  return card;
}
