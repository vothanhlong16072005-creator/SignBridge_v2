import { Suspense } from "react";
import { DictionaryExplorer } from "@/components/dictionary/DictionaryExplorer";

export default function DictionaryPage() {
  return (
    <Suspense
      fallback={
        <div
          aria-busy="true"
          className="h-48 animate-pulse rounded-panel border border-border bg-surface"
        />
      }
    >
      <DictionaryExplorer />
    </Suspense>
  );
}

