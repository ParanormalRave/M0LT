/** Text sized to fill the width it is given, like a poster. */
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";

interface FitTextProps {
  /** The plain words, used for measuring and for screen readers. */
  text: string;
  /** Tallest the letters may get, as a share of the screen height. */
  maxHeight?: number;
  /** How many times taller than normal to pull the letters on a tall phone. */
  tall?: number;
  className?: string;
  /** Animated version of the words. Without it the plain words are shown. */
  children?: ReactNode;
}

export function FitText({ text, maxHeight = 0.3, tall = 1, className = "", children }: FitTextProps) {
  const box = useRef<HTMLSpanElement>(null);
  const ruler = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    /** Measures the words at 100px, then scales them to the box. */
    const fit = () => {
      if (!box.current || !ruler.current) return;
      const widthAt100 = ruler.current.offsetWidth;
      if (widthAt100 === 0) return;
      const size = Math.min((box.current.clientWidth / widthAt100) * 99, window.innerHeight * maxHeight);
      box.current.style.setProperty("--fit-size", `${size}px`);
    };
    fit();
    void document.fonts.ready.then(fit);
    const observer = new ResizeObserver(fit);
    if (box.current) observer.observe(box.current);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [text, maxHeight]);

  return (
    <span ref={box} className={`fit ${className}`} style={{ "--tall": tall } as CSSProperties}>
      <span ref={ruler} className="fit-ruler" aria-hidden="true">{text}</span>
      {children ? <><span className="visually-hidden">{text}</span><span className="fit-words" aria-hidden="true">{children}</span></> : <span className="fit-words">{text}</span>}
    </span>
  );
}

interface LettersProps {
  text: string;
  /** Seconds before the first letter moves. */
  delay?: number;
  /** Which movement to use. Each one is defined in styles.css. */
  move: "slam" | "break" | "rise";
  /** Seconds between letters. */
  gap?: number;
}

/** Splits words into letters that move one after another. Use inside something that also has the plain text. */
export function Letters({ text, delay = 0, move, gap = 0.045 }: LettersProps) {
  let count = 0;
  return (
    <span className={`letters move-${move}`}>
      {text.split(" ").map((word, wordIndex) => (
        <span key={wordIndex} className="word">
          {[...word].map((letter) => {
            const index = count++;
            const style = {
              animationDelay: `${delay + index * gap}s`,
              "--tilt": `${[-24, 17, -9, 31, -15, 22, -28, 11][index % 8]}deg`, "--fall": `${[0.16, 0.3, 0.1, 0.24, 0.34, 0.14, 0.27, 0.2][index % 8]}em`,
            } as CSSProperties;
            return <span key={index} className="letter" style={style}>{letter}</span>;
          })}
        </span>
      ))}
    </span>
  );
}
