import { useState } from "react";
import { useReducedMotion } from "motion/react";
import { Button } from "@/components/ui/button";
import { MoltIntro } from "@/brand/MoltIntro";
import { MoltLoader } from "@/brand/MoltLoader";
import { MoltMark } from "@/brand/MoltMark";

/**
 * Component bench for MoltIntro + MoltLoader (see .hstack/ui/DESIGN.md,
 * "Addendum — MoltIntro / MoltLoader"). Testing only — never shipped.
 * Labels only: the copy is the component names, nothing more. The loader
 * needs no props to drive: it runs its shed loop on mount (after its
 * 250ms show delay) and never shows progress of any kind. The Lavender
 * toggle demos MoltIntro's background prop: on lavender the intro hands
 * off (at onFinished) into the static end-state mark on the same surface,
 * so the unmount shows no colour jump.
 */
export default function MoltPreview() {
  const [introKey, setIntroKey] = useState(0);
  const [introDone, setIntroDone] = useState(false);
  const [lavender, setLavender] = useState(false);
  const reduced = useReducedMotion();

  const replay = () => {
    setIntroDone(false);
    setIntroKey((k) => k + 1);
  };

  return (
    <main className="mx-auto flex min-h-full w-full max-w-[720px] flex-col gap-16 px-4 py-16 md:gap-24 md:px-6 md:py-24">
      <h1 className="sr-only">M0LT motion preview</h1>

      <section className="flex flex-col gap-4">
        <h2 className="text-[13px] leading-4 text-muted-foreground">
          Opening animation
        </h2>
        <div
          className="relative aspect-[16/10] min-h-[260px] w-full overflow-hidden rounded-[14px] border border-border bg-background"
          style={lavender ? { background: "#ECE8FE" } : undefined}
        >
          {lavender && introDone ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <MoltMark
                showOutline={reduced === true}
                className="h-auto w-[clamp(160px,26vmin,300px)]"
              />
            </div>
          ) : (
            <MoltIntro
              key={introKey}
              className="absolute inset-0 flex items-center justify-center"
              background={lavender ? "#ECE8FE" : undefined}
              onFinished={() => setIntroDone(true)}
            />
          )}
        </div>
        <div className="flex items-center justify-between">
          <Button
            variant="outline"
            className="h-12 px-5"
            aria-pressed={lavender}
            onClick={() => setLavender((v) => !v)}
          >
            {lavender ? "Charcoal background" : "Lavender background"}
          </Button>
          <Button variant="outline" className="h-12 px-5" onClick={replay} disabled={!introDone}>
            Replay
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-6">
        <h2 className="text-[13px] leading-4 text-muted-foreground">
          Loading indicator
        </h2>
        <div className="flex justify-center">
          <div
            className={lavender ? "rounded-[14px] p-6" : undefined}
            style={lavender ? { background: "#ECE8FE" } : undefined}
          >
            <MoltLoader />
          </div>
        </div>
      </section>
    </main>
  );
}
