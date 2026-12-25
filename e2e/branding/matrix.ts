import type { LearnerThemeId } from '@open-lms/contracts';
export const api = 'http://127.0.0.1:32481';
export const layouts = [
  ['Paper', 'paper'],
  ['Room', 'studio'],
  ['Atlas', 'atlas'],
] as const satisfies readonly [string, LearnerThemeId][];
export const palettes = [
  ['Default', '#10515A'],
  ['Accenture', '#A100FF'],
  ['BCG', '#008F5D'],
  ['Deloitte', '#86BC25'],
  ['IBM', '#0F62FE'],
  ['McKinsey', '#051C2C'],
  ['PwC', '#D04A02'],
  ['EY', '#FFE600'],
  ['Bain', '#CC0000'],
  ['Tiffany', '#81D8D0'],
  ['Slate', '#343A46'],
] as const;
