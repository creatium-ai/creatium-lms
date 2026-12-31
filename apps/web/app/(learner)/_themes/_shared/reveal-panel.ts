import { createContext } from 'react';

/** Lets a message open its panel when the panel can be closed. */
export const SetPanelOpen = createContext<((open: boolean) => void) | null>(null);
