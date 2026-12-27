const WORDS = ['', 'true', 'false'];

/** Only the web app has this switch. The API says the same of its own, in mistyped-settings.ts. */
export function checkFrontPageSwitch(): void {
  if (!WORDS.includes(process.env.LMS_FRONT_PAGE ?? '')) {
    console.warn('LMS_FRONT_PAGE is neither true nor false. It counts as false.');
  }
}
