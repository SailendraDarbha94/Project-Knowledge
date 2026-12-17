'use client';

import { useSyncExternalStore } from 'react';

/**
 * Low power mode: the scene drawn with less work, for a machine that is busy
 * with something else (sharing its screen on a call, say) or simply slow.
 *
 * The choice is about this device, not this person, so it is kept in this
 * browser and not on the account: the same reader may have a fast desktop and
 * a slow laptop. Left on `auto`, the scene measures its own frame rate and
 * decides for itself (see `frameRate.ts` in `packages/tree`).
 */
export const LOW_POWER_SETTINGS = ['auto', 'on', 'off'] as const;
export type LowPowerSetting = (typeof LOW_POWER_SETTINGS)[number];

const DEFAULT_SETTING: LowPowerSetting = 'auto';
const SETTING_KEY = 'yggdrasil:low-power';

interface PowerState {
  setting: LowPowerSetting;
  /** What the frame rate watcher has decided. Only counts while the setting is `auto`. */
  autoLow: boolean;
}

const SERVER_STATE: PowerState = { setting: DEFAULT_SETTING, autoLow: false };

let state: PowerState | null = null;
const listeners = new Set<() => void>();

const isSetting = (value: unknown): value is LowPowerSetting =>
  LOW_POWER_SETTINGS.includes(value as LowPowerSetting);

function read(): PowerState {
  if (state) return state;
  let setting = DEFAULT_SETTING;
  try {
    const stored = window.localStorage.getItem(SETTING_KEY);
    if (isSetting(stored)) setting = stored;
  } catch {
    // Storage can be switched off; the setting then lasts until the page is closed.
  }
  state = { setting, autoLow: false };
  return state;
}

function write(next: PowerState): void {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setLowPowerSetting(setting: LowPowerSetting): void {
  try {
    window.localStorage.setItem(SETTING_KEY, setting);
  } catch {
    // Nothing depends on this having worked.
  }
  // A fresh start for the watcher whenever the reader takes or hands back control.
  write({ setting, autoLow: false });
}

/** Called by the frame rate watcher inside the canvas. */
export function setAutoLow(autoLow: boolean): void {
  const current = read();
  if (current.autoLow !== autoLow) write({ ...current, autoLow });
}

export interface LowPower extends PowerState {
  /** Whether the scene is in low power right now. */
  low: boolean;
}

export function useLowPower(): LowPower {
  const { setting, autoLow } = useSyncExternalStore(subscribe, read, () => SERVER_STATE);
  return { setting, autoLow, low: setting === 'on' || (setting === 'auto' && autoLow) };
}
