/** A number that counts up from zero and ticks as it goes. */
import { useEffect, useState } from "react";
import { sound } from "../sound/sound";

interface CountUpProps {
  to: number;
  /** Seconds before it starts, and how long it takes. */
  delay?: number;
  seconds?: number;
  calm: boolean;
}

export function CountUp({ to, delay = 0, seconds = 1.1, calm }: CountUpProps) {
  const decimals = Number.isInteger(to) ? 0 : 1;
  const [value, setValue] = useState(calm ? to : 0);

  useEffect(() => {
    if (calm) return;
    const start = performance.now() + delay * 1000;
    let request = 0;
    let lastTick = -1;
    const step = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - start) / (seconds * 1000)));
      const eased = 1 - (1 - progress) ** 3;
      setValue(to * eased);
      const tick = Math.floor(eased * 14);
      if (tick !== lastTick && progress > 0 && progress < 1) sound.tick(tick);
      lastTick = tick;
      if (progress < 1) request = requestAnimationFrame(step);
      else sound.hit(4);
    };
    request = requestAnimationFrame(step);
    return () => cancelAnimationFrame(request);
  }, [to, delay, seconds, calm]);

  return <>{value.toFixed(decimals)}</>;
}
