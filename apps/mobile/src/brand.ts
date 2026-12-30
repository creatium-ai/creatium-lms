import { createContext, useContext } from 'react';

/** The main color of the LMS on screen. The server already made it dark enough for white words. */
export const Brand = createContext<string | undefined>(undefined);

/** Buttons and titles take the company's color. Without one, the standard look stays. */
export function useBrand() {
  const color = useContext(Brand);
  return color
    ? { fill: { backgroundColor: color, backgroundImage: 'none' }, words: { color } }
    : { fill: undefined, words: undefined };
}
