"use client";

import { useSyncExternalStore } from "react";
import type { UnderwriterRole } from "@uwq/shared";

/**
 * Who is deciding: the name for the decision log and their authority level.
 * There is no auth in this practice project; both live in localStorage, and
 * the role is a demo switch, not a permission anyone has granted.
 */
const NAME_KEY = "uwq.underwriter";
const ROLE_KEY = "uwq.role";
const DEFAULT_NAME = "Demo Underwriter";
const DEFAULT_ROLE: UnderwriterRole = "underwriter";
const listeners = new Set<() => void>();

export const ROLE_LABEL: Record<UnderwriterRole, string> = {
  underwriter: "Underwriter",
  senior: "Senior underwriter",
};

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || DEFAULT_NAME;
  } catch {
    return DEFAULT_NAME;
  }
}

function readRole(): UnderwriterRole {
  try {
    return localStorage.getItem(ROLE_KEY) === "senior" ? "senior" : DEFAULT_ROLE;
  } catch {
    return DEFAULT_ROLE;
  }
}

const notify = () => listeners.forEach((l) => l());
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export function setUnderwriter(name: string) {
  localStorage.setItem(NAME_KEY, name.trim() || DEFAULT_NAME);
  notify();
}

export function setUnderwriterRole(role: UnderwriterRole) {
  localStorage.setItem(ROLE_KEY, role);
  notify();
}

export function useUnderwriter(): string {
  return useSyncExternalStore(subscribe, readName, () => DEFAULT_NAME);
}

export function useUnderwriterRole(): UnderwriterRole {
  return useSyncExternalStore(subscribe, readRole, () => DEFAULT_ROLE);
}
