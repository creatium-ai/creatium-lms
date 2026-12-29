// A phone or a tablet shows one page of a framed PDF, or nothing at all, whatever it says of itself.
const HAND_HELD = /iPhone|iPad|iPod|Android/i;
/** An iPad says it is a Mac. No Mac has a screen to touch. */
const isTablet = ({ userAgent, maxTouchPoints }: Navigator): boolean =>
  userAgent.includes('Macintosh') && maxTouchPoints > 1;

/** Whether this browser has a viewer that shows all of a PDF inside a page. */
export const showsPdf = (browser: Navigator = navigator): boolean =>
  // Missing in an older browser, which then has a viewer.
  (browser.pdfViewerEnabled as boolean | undefined) !== false &&
  !HAND_HELD.test(browser.userAgent) &&
  !isTablet(browser);
