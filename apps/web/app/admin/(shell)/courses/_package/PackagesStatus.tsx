'use client';

import { createContext, useContext, type JSX, type ReactNode } from 'react';

// Offered until the API says otherwise: a refused upload still explains itself.
const TakesPackages = createContext(true);

export interface PackagesStatusProps {
  takesPackages: boolean;
  children: ReactNode;
}

/** Tells the screens inside whether this install takes SCORM and cmi5 packages. */
export function PackagesStatus({ takesPackages, children }: PackagesStatusProps): JSX.Element {
  return <TakesPackages.Provider value={takesPackages}>{children}</TakesPackages.Provider>;
}

/** Whether to offer an upload of a package. The API decides about each upload itself. */
export const useTakesPackages = (): boolean => useContext(TakesPackages);
