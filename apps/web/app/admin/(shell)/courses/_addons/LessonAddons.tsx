'use client';

import type { LessonAddons as Answer } from '@open-lms/contracts';
import { createContext, useContext, type JSX, type ReactNode } from 'react';

export type LessonAddon = Answer['items'][number];

const Known = createContext<readonly LessonAddon[]>([]);

export interface LessonAddonsProps {
  addons: readonly LessonAddon[];
  children: ReactNode;
}

/** Tells the screens inside which kinds of lesson the add-ons of the company bring. */
export function LessonAddons({ addons, children }: LessonAddonsProps): JSX.Element {
  return <Known.Provider value={addons}>{children}</Known.Provider>;
}

/** Also those that are stopped: lessons of them keep their name. */
export const useLessonAddons = (): readonly LessonAddon[] => useContext(Known);

/** The add-on a lesson opens, if its tool is one. */
export const useAddonOf = (toolId?: string): LessonAddon | undefined =>
  useLessonAddons().find((addon) => addon.toolId === toolId);
