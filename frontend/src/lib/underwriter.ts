"use client";

import { useSyncExternalStore } from "react";

/**
 * The underwriter's name for the decision log. There is no auth in this
 * practice project; the name lives in localStorage.
 */
const KEY = "uwq.underwriter";
const DEFAULT_NAME = "Demo Underwriter";
const listeners = new Set<() => void>();

function read(): string {
  try {
    return localStorage.getItem(KEY) || DEFAULT_NAME;
  } catch {
    return DEFAULT_NAME;
  }
}

export function setUnderwriter(name: string) {
  localStorage.setItem(KEY, name.trim() || DEFAULT_NAME);
  listeners.forEach((l) => l());
}

export function useUnderwriter(): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => DEFAULT_NAME,
  );
}
