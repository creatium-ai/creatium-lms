import { expect, it } from 'vitest';
import { showsPdf } from '../shows-pdf';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/149.0.0.0 Safari/537.36';
const PIXEL = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/149.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile';

it.each<[string, string, number, boolean | undefined, boolean]>([
  ['a computer', WINDOWS, 0, true, true],
  ['a computer with a screen to touch', WINDOWS, 10, true, true],
  ['a Mac', MAC, 0, true, true],
  ['a browser too old to say', WINDOWS, 0, undefined, true],
  ['a computer that saves every PDF', WINDOWS, 0, false, false],
  ['an iPhone, which shows one page', IPHONE, 5, true, false],
  ['an iPad, which says it is a Mac', MAC, 5, true, false],
  ['an Android phone', PIXEL, 5, true, false],
])('%s', (_, userAgent, maxTouchPoints, pdfViewerEnabled, shows) => {
  const browser = { userAgent, maxTouchPoints, pdfViewerEnabled } as Navigator;
  expect(showsPdf(browser)).toBe(shows);
});
