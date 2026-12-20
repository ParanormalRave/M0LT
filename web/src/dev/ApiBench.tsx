import { useEffect, useState } from "react";
import { fetchReport } from "../api/report";
import type { StoryCardDef } from "../components/StoryShell";
import { buildCards, LoadingView, ShellStage } from "../App";

/** Bench against the live API (shipped wire shape), pinned like the
 *  mock benches. Dev-only; removed with the bench in the 4c cleanup. */
export function ApiBench({ piece, n }: { piece: string; n: number }) {
  const [cards, setCards] = useState<StoryCardDef[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetchReport("latest").then((res) => {
      if (!cancelled && res.status === "ok") setCards(buildCards(res.report));
    });
    return () => {
      cancelled = true;
    };
  }, []);
  if (!cards) return <LoadingView />;
  let target = 0;
  if (piece === "urgent") {
    const urgentIndexes = cards
      .map((card, i) => (card.id === "urgent" ? i : -1))
      .filter((i) => i >= 0);
    target = urgentIndexes[Math.min(n - 1, urgentIndexes.length - 1)] ?? 0;
  }
  return <ShellStage cards={cards} initialIndex={target} durationMs={600000} />;
}
