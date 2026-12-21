"use client";

import { useEffect, useState } from "react";
import { useWorkloadStore } from "@/lib/store/workload-store";

/**
 * True once the persisted Zustand draft has rehydrated on the client.
 * Interactive controls that would otherwise submit natively before React
 * attaches (or read pre-hydration state) wait for this flag.
 */
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    let active = true;
    const mark = () => {
      if (active) setHydrated(true);
    };
    const unsubscribe = useWorkloadStore.persist.onFinishHydration(mark);
    void Promise.resolve(useWorkloadStore.persist.rehydrate())
      .then(mark)
      .catch(mark);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return hydrated;
}
