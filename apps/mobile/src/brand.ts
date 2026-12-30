import { createContext, useContext } from 'react';

/** The main color of the LMS on screen. The server already made it dark enough for white words. */
export const Brand = createContext<string | undefined>(undefined);

/** A little darker and still solid, so the words on a pressed button stay as easy to read. */
function pressedColor(color: string) {
  const parts = [1, 3, 5].map((at) => Math.round(parseInt(color.slice(at, at + 2), 16) * 0.85));
  return '#' + parts.map((part) => part.toString(16).padStart(2, '0')).join('');
}

/** Buttons and titles take the company's color. Without one, the standard look stays. */
export function useBrand() {
  const color = useContext(Brand);
  if (!color) {
    return {};
  }
  const fill = { backgroundColor: color, backgroundImage: 'none' };
  return { fill, pressed: { backgroundColor: pressedColor(color) }, words: { color } };
}
