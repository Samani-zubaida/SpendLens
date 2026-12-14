"use client";

import { useSyncExternalStore } from "react";
import {
  buildWorkspaceSignature,
  getCalculationClientSnapshot,
  getCalculationServerSnapshot,
  getWorkspaceClientSnapshot,
  getWorkspaceServerSnapshot,
  subscribeCalculationStore,
  subscribeWorkspaceStore,
} from "@/components/calculator/storage";
import {
  getSavedReportsClientSnapshot,
  getSavedReportsServerSnapshot,
  subscribeSavedReportsStore,
} from "@/lib/reports/local-reports";

const emptySubscribe = () => () => {};

export function useIsHydrated(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

export function useWorkspaceStore() {
  return useSyncExternalStore(
    subscribeWorkspaceStore,
    getWorkspaceClientSnapshot,
    getWorkspaceServerSnapshot
  );
}

export function useCalculationStore() {
  return useSyncExternalStore(
    subscribeCalculationStore,
    getCalculationClientSnapshot,
    getCalculationServerSnapshot
  );
}

export function useSavedReportsStore() {
  return useSyncExternalStore(
    subscribeSavedReportsStore,
    getSavedReportsClientSnapshot,
    getSavedReportsServerSnapshot
  );
}

export function useWorkspaceCalculationState() {
  const workspace = useWorkspaceStore();
  const calculation = useCalculationStore();

  const currentSignature = buildWorkspaceSignature(
    workspace.workloads,
    workspace.options
  );

  const isStale =
    calculation.snapshot !== null &&
    (workspace.workloads.length === 0 ||
      calculation.snapshot.inputSignature !== currentSignature);

  return {
    workspace,
    calculation,
    currentSignature,
    isStale,
  };
}
