'use client';

import { createContext, useContext, type JSX, type ReactNode } from 'react';

// Offered until the API says otherwise: a refused upload still explains itself.
const TakesPackages = createContext(true);
// Left out until the API says so: a server of an earlier version has no such upload.
const LibraryTakesPackages = createContext(false);

export interface PackagesStatusProps {
  takesPackages: boolean;
  /** The library keeps them too, for many courses. */
  library?: boolean;
  children: ReactNode;
}

/** Tells the screens inside whether this install takes SCORM and cmi5 packages. */
export function PackagesStatus(props: PackagesStatusProps): JSX.Element {
  const { takesPackages, library = false, children } = props;
  return (
    <TakesPackages.Provider value={takesPackages}>
      <LibraryTakesPackages.Provider value={library}>{children}</LibraryTakesPackages.Provider>
    </TakesPackages.Provider>
  );
}

/** Whether to offer an upload of a package. The API decides about each upload itself. */
export const useTakesPackages = (): boolean => useContext(TakesPackages);

/** Whether to offer an upload of a package to the library. */
export const useLibraryTakesPackages = (): boolean => useContext(LibraryTakesPackages);
