/**
 * The M0LT logo animation, drawn on a canvas. A grey snake slithers in and forms the M,
 * the skin rolls back from its head, a green snake pulls out, and it swells into the right
 * half of the logo while the empty scaly skin stays as the left half.
 * The shapes come from the logo file, so the animation always ends on the real logo.
 */
import logoSource from "../assets/m0lt-logo.svg?raw";

/** When each part happens, in seconds. */
export const logoMoments = { stuck: 1.5, burst: 2.05, open: 2.45, pull: 2.45, arrive: 3.75, free: 3.8, swell: 3.9, swellEnd: 4.8, done: 5.2 } as const;
const T = logoMoments;

const shapes = [...logoSource.matchAll(/<path d="([^"]+)"/g)].map((match) => match[1]);
const RIGHT = new Path2D(shapes[0]);
const NEW = new Path2D(shapes[2]);
const OLD = new Path2D(shapes[3]);
const SCALES = [shapes[5], shapes[6], shapes[7]].map((shape) => new Path2D(shape));

const SHADES = ["#A9ABB8", "#878998", "#696B7A"];
const SKIN_BASE = "#30323C";
const GREEN = "#49E896";
const SKIN_GREY = "#80818F";
const SKIN_DARK = "#5C5E6B";
const EYE = "#0E0F13";
const MARK = "#15803D";
const TONGUE = "#FF5F52";

/** The route: in from the left, then along the whole M. */
const M = "C354 815 354 800 354 770L354 470C354 425 385 405 418 405C445 405 462 420 480 438L600 565C622 590 628 614 645 614C662 614 668 590 690 565L810 438C828 420 845 405 872 405C905 405 936 425 936 470L936 770C936 805 926 828 915 845";
const STEP = 3;

interface Point { x: number; y: number; a: number }

function buildRoute() {
  let into = "M-1400 1010Q-1340 950 -1280 1010";
  for (let x = -1160; x <= 160; x += 120) into += `T${x} 1010`;
  into += "S345 960 347 845";
  const path = (d: string) => {
    const element = document.createElementNS("http://www.w3.org/2000/svg", "path");
    element.setAttribute("d", d);
    return element;
  };
  const start = path(into).getTotalLength();
  const full = path(into + M);
  const end = full.getTotalLength();
  // Sample the route, then average neighbours so every bend is soft
  let points: [number, number][] = [];
  for (let s = 0; s <= end; s += STEP) {
    const p = full.getPointAtLength(s);
    points.push([p.x, p.y]);
  }
  for (let pass = 0; pass < 3; pass++) {
    const before = points;
    points = before.map((_, i) => {
      const w = Math.min(9, i, before.length - 1 - i);
      let x = 0;
      let y = 0;
      for (let j = i - w; j <= i + w; j++) { x += before[j][0]; y += before[j][1]; }
      return [x / (2 * w + 1), y / (2 * w + 1)];
    });
  }
  // Where the skin tears: the gap in the logo
  let gap = Math.ceil(start / STEP);
  while (points[gap][0] < 551) gap++;
  return { points, start, end, tear: gap * STEP };
}

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const smooth = (v: number) => v * v * (3 - 2 * v);

export interface LogoAnimation {
  draw: (seconds: number) => void;
  resize: () => void;
}

export function createLogoAnimation(canvas: HTMLCanvasElement, background: string): LogoAnimation {
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("No 2D canvas");
  const c = pen;
  const { points, start: START, end: END, tear: TEAR } = buildRoute();
  const SKIN_LEN = TEAR - START + 20; // the old skin is exactly the left half of the M
  let width = 0;
  let height = 0;
  let ratio = 1;
  let scale = 1;
  let first = 0;

  const at = (s: number): Point => {
    const i = Math.max(1, Math.min(points.length - 2, Math.round(s / STEP)));
    const a = points[i - 1];
    const b = points[i + 1];
    return { x: points[i][0], y: points[i][1], a: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  };

  function resize() {
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    scale = Math.min((width * 0.78) / 708, (height * 0.5) / 512);
    const left = 645 - width / 2 / scale - 60;
    first = Math.max(0, points.findIndex((p) => p[0] > left)) * STEP;
  }

  function head(p: Point, size: number, t: number, old: boolean) {
    c.save();
    c.translate(p.x, p.y);
    c.rotate(p.a);
    c.scale(size, size);
    const flickPhase = (t % 1.1) / 0.34;
    const flick = !old && flickPhase < 1 ? Math.sin(flickPhase * Math.PI) : 0;
    if (flick > 0.02) {
      const n = 34 + 30 * flick;
      c.strokeStyle = TONGUE;
      c.lineWidth = 5;
      c.lineCap = c.lineJoin = "round";
      c.beginPath();
      c.moveTo(30, 0); c.lineTo(n, 0); c.moveTo(n + 13, -9); c.lineTo(n, 0); c.lineTo(n + 13, 9);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(-58, -27);
    c.bezierCurveTo(-38, -50, 4, -44, 30, -25);
    c.bezierCurveTo(50, -12, 50, 12, 30, 25);
    c.bezierCurveTo(4, 44, -38, 50, -58, 27);
    c.closePath();
    c.fillStyle = old ? SKIN_GREY : GREEN;
    c.fill();
    for (const y of [-25, 25]) {
      c.fillStyle = old ? "#C3C6D2" : EYE;
      c.beginPath(); c.ellipse(-3, y, 10, 8.5, 0, 0, 7); c.fill();
      if (!old) { c.fillStyle = "#fff"; c.beginPath(); c.arc(1, y - 2.5, 3, 0, 7); c.fill(); }
    }
    c.fillStyle = old ? SKIN_DARK : MARK;
    for (const y of [-6, 6]) { c.beginPath(); c.arc(34, y, 2.4, 0, 7); c.fill(); }
    c.restore();
  }

  /** Overlapping discs along the route, so the width can change along the length. */
  function tube(from: number, to: number, radius: (s: number) => number) {
    const path = new Path2D();
    for (let s = Math.max(0, from); s <= to; s += STEP) {
      const q = points[Math.round(s / STEP)];
      if (!q) break;
      const r = radius(s);
      if (r <= 0) continue;
      path.moveTo(q[0] + r, q[1]);
      path.arc(q[0], q[1], r, 0, 7);
    }
    return path;
  }
  const thin = (tail: number, taper: number) => (s: number) => 29 * Math.min(1, Math.max(0, (s - tail) / taper) ** 0.6);

  /** Small scales on the skin while the snake still wears it. */
  function wornScales(from: number, to: number, h: number, radius: (s: number) => number) {
    c.beginPath();
    for (let d = 62, i = 0; d < SKIN_LEN - 50; d += 15, i++) {
      const s = h - d;
      if (s < from || s > to) continue;
      const p = at(s);
      const r = radius(s);
      const nx = -Math.sin(p.a);
      const ny = Math.cos(p.a);
      const tx = Math.cos(p.a);
      const ty = Math.sin(p.a);
      for (const v of i % 2 ? [-0.5, 0.5] : [0]) {
        const x = p.x + nx * r * v;
        const y = p.y + ny * r * v;
        const w = r * 0.42;
        c.moveTo(x - nx * w, y - ny * w);
        c.quadraticCurveTo(x - tx * r * 0.55, y - ty * r * 0.55, x + nx * w, y + ny * w);
      }
    }
    c.strokeStyle = SKIN_DARK;
    c.lineWidth = 3.2;
    c.lineCap = "round";
    c.stroke();
  }

  function emptySkin() {
    c.fillStyle = SKIN_BASE;
    c.fill(OLD);
    SCALES.forEach((shape, i) => { c.fillStyle = SHADES[i]; c.fill(shape); });
  }

  function draw(t: number) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = background;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * (width / 2 - 645 * scale), ratio * (height * 0.46 - 612 * scale));
    const swell = span(t, T.swell, T.swellEnd);
    const grow = swell;
    // The head slithers to the gap, strains against the old skin, then bursts out and carries on
    const k = span(t, T.burst, T.arrive);
    const h = t < T.burst
      ? first + (TEAR - first) * (1 - (1 - span(t, 0, T.stuck)) ** 1.5)
      : TEAR + (END - TEAR) * (0.5 * smooth(k) + 0.5 * (1 - (1 - k) ** 1.6));
    const skinHead = Math.min(h, TEAR);
    const front = TEAR + 34 - 46 * smooth(span(t, T.burst, T.open)); // its mouth rolls back off the face
    const pulled = smooth(span(t, T.pull, T.free)); // the tail slides out last
    const tail = skinHead - SKIN_LEN + (SKIN_LEN + 14) * pulled;
    const snake = thin(tail, 240 - 110 * pulled);
    const worn = thin(skinHead - SKIN_LEN, 240);
    const peeling = t >= T.burst;

    // 1. The empty skin, left of the tear
    if (pulled > 0) {
      c.save();
      if (swell < 1) {
        const eased = smooth(swell);
        const edge = Math.min(tail + 8, TEAR - 10);
        const radius = thin(TEAR - SKIN_LEN, 240);
        c.clip(tube(START - 20, edge, (s) => radius(s) + (100 - radius(s)) * eased));
      }
      if (swell > 0) c.clip(OLD);
      emptySkin();
      c.restore();
    }

    // 2. The new snake
    if (peeling && grow < 1) {
      const radius = (s: number) => snake(s) * (1 - grow + grow * Math.min(1, Math.max(0, h - s) / 110));
      c.fillStyle = GREEN;
      c.fill(tube(Math.max(tail, front - 20), h, radius));
      const alpha = 0.55 * (1 - clamp(grow * 2.5));
      if (alpha > 0) {
        c.fillStyle = MARK;
        c.globalAlpha = alpha;
        for (let d = 92; ; d += 44) {
          const s = h - d;
          if (s < Math.max(tail + 30, front)) break;
          const p = at(s);
          const r = snake(s);
          c.save(); c.translate(p.x, p.y); c.rotate(p.a);
          c.beginPath(); c.ellipse(0, 0, r * 0.34, r * 0.62, 0, 0, 7); c.fill();
          c.restore();
        }
        c.globalAlpha = 1;
      }
    }

    // 3. The skin still being worn, and its rolled-back edge
    if (t < T.free) {
      const a = Math.max(0, tail);
      const b = Math.min(skinHead, front);
      if (b > a) {
        c.fillStyle = GREEN;
        c.fill(tube(a, b, (s) => worn(s) - 2));
        c.globalAlpha = 1 - 0.3 * span(t, T.stuck - 0.2, T.burst);
        c.fillStyle = SKIN_GREY;
        c.fill(tube(a, b, worn));
        c.globalAlpha = 1;
        wornScales(a, b, skinHead, worn);
      }
      if (peeling) {
        const gone = span(t, T.free - 0.3, T.free);
        const bunch = smooth(span(t, T.burst, T.open));
        for (let i = 3; i >= 0; i--) {
          const p = at(front - i * (6 + 5 * bunch));
          const r = (31 + 10 * Math.sin((i + 1) * 0.8) + 4 * bunch) * (1 - gone * 0.5);
          c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.globalAlpha = 1 - gone;
          c.beginPath(); c.ellipse(0, 0, 10 + 5 * bunch, r, 0, 0, 7);
          c.fillStyle = SHADES[i % 2 ? 1 : 0]; c.fill();
          c.strokeStyle = SKIN_DARK; c.lineWidth = 3; c.stroke();
          c.restore();
        }
      }
    }

    // 4. The snake swells into the solid half of the logo, tail first
    if (grow > 0) {
      c.fillStyle = GREEN;
      const fat = grow < 1 ? tube(TEAR - 30, END, (s) => smooth(clamp(grow * 1.7 - ((s - TEAR) / (END - TEAR)) * 0.7)) * 120) : null;
      const part = (shape: Path2D) => {
        if (!fat) return c.fill(shape);
        c.save(); c.clip(shape); c.fill(fat); c.restore();
      };
      part(RIGHT);
      c.save();
      c.clip(RIGHT);
      if (fat) c.clip(fat);
      c.globalAlpha = clamp(grow * 2 - 1);
      const shade = c.createLinearGradient(668, 541, 700, 509);
      shade.addColorStop(0, "rgba(8,60,34,.6)");
      shade.addColorStop(1, "rgba(8,60,34,0)");
      c.fillStyle = shade;
      c.fillRect(560, 400, 300, 290);
      c.restore();
      c.fillStyle = GREEN;
      part(NEW);
    }

    // 5. The head
    const headSize = 1 - smooth(span(grow, 0.1, 0.75));
    if (headSize > 0.01) {
      const p = at(h - 50 * span(grow, 0.1, 0.75));
      const rub = Math.sin(span(t, T.stuck, T.burst) * Math.PI * 6) * 0.14;
      head({ x: p.x, y: p.y, a: p.a + (peeling ? 0 : rub) }, headSize, t, !peeling);
    }
  }

  resize();
  return { draw, resize };
}
