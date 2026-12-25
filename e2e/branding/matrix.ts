import type { LearnerThemeId } from '@open-lms/contracts';
export const api = 'http://127.0.0.1:32481';
export const layouts = [
  ['Paper', 'paper'],
  ['Room', 'studio'],
  ['Atlas', 'atlas'],
] as const satisfies readonly [string, LearnerThemeId][];
export const palettes = [
  ['Default', '#10515A'],
  ['Violet', '#A100FF'],
  ['Green', '#008F5D'],
  ['Lime', '#86BC25'],
  ['Blue', '#0F62FE'],
  ['Navy', '#051C2C'],
  ['Orange', '#D04A02'],
  ['Yellow', '#FFE600'],
  ['Red', '#CC0000'],
  ['Aqua', '#81D8D0'],
  ['Slate', '#343A46'],
] as const;
