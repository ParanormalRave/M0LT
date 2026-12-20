import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MoltIntro } from "@/brand/MoltIntro";
import { MoltLoader } from "@/brand/MoltLoader";

/**
 * Component bench for MoltIntro + MoltLoader (see .hstack/ui/DESIGN.md,
 * "Addendum — MoltIntro / MoltLoader"). Testing only — never shipped.
 * Labels only: the copy is the component names, nothing more. The loader
 * needs no props to drive: it runs its shed loop on mount (after its
 * 250ms show delay) and never shows progress of any kind.
 */
export default function MoltPreview() {
  const [introKey, setIntroKey] = useState(0);
  const [introDone, setIntroDone] = useState(false);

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
        <div className="relative aspect-[16/10] min-h-[260px] w-full overflow-hidden rounded-[14px] border border-border bg-background">
          <MoltIntro
            key={introKey}
            className="absolute inset-0 flex items-center justify-center"
            onFinished={() => setIntroDone(true)}
          />
        </div>
        <div className="flex justify-end">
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
          <MoltLoader />
        </div>
      </section>
    </main>
  );
}
