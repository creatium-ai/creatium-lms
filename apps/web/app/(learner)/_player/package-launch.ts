import type { LaunchResponse, PackagePage } from '@open-lms/contracts';

/** A line of the menu of a content package, with the address of its page. */
export interface MenuPage {
  title: string;
  level: number;
  /** Null for a heading above other pages. */
  url: string | null;
  /** No browser shows it in our frame, such as a PDF: it opens in a tab. */
  newTab?: true;
}

/** What a launch gave to open. It holds the launch's secret: never shown, kept or shared. */
export interface PackageOpening {
  url: string;
  /** Sent to the address in a form, for an outside tool; null when the address is all it takes. */
  form: Readonly<Record<string, string>> | null;
  /** Whether the frame says how it is doing, as a SCORM one does. */
  reports: boolean;
  /** How often to read what was saved, until the course is completed. */
  readEveryMs: number;
  /** It must not, or cannot, run in a frame of this page. */
  ownWindow: boolean;
  /** Its frame may use the microphone. */
  mayRecord: boolean;
  /** Milliseconds from the launch in which it can be left and still save. */
  lastsMs: number;
  /** The pages of a content package, which reports nothing. Left out for everything else. */
  menu?: readonly MenuPage[];
  /** The first of them opens in a tab, so there is no frame to begin with. */
  startsInTab?: true;
}

export const NOW_AND_THEN_MS = 30_000;
// cmi5 content saves straight to the server, and nothing tells this page about it.
const SOON_MS = 5000;
const TIME_TO_SAVE_MS = 60_000;
// The tool's own sign-in decides how long it stays open; this only ends a page left open for days.
const TOOL_LASTS_MS = 24 * 60 * 60_000;

const originOf = (address: string | null): string | null =>
  address !== null && URL.canParse(address) ? new URL(address).origin : null;

/** Content on a site of its own, not on the LMS's content origin. Sites often refuse a frame. */
function isElsewhere(launchUrl: string): boolean {
  const { origin, searchParams } = new URL(launchUrl);
  return originOf(searchParams.get('endpoint')) !== origin;
}

/** Only what is in the package: nothing its manifest says can lead the frame elsewhere. */
function addressIn(folder: string, href?: string): string | null {
  if (href === undefined || !URL.canParse(href, folder)) {
    return null;
  }
  const { href: address } = new URL(href, folder);
  return address.startsWith(folder) ? address : null;
}

/** What a package of SCORM opens, or one that only has pages: its first page, with the menu. */
function pagesOf(folder: string, menu?: readonly PackagePage[]) {
  if (menu === undefined) {
    return { url: folder, reports: true };
  }
  const pages = menu.map(({ title, level, href, newTab }): MenuPage => {
    const url = addressIn(folder, href);
    return { title, level, url, ...(url !== null && newTab && { newTab }) };
  });
  const first = pages.find(({ url }) => url !== null);
  const startsInTab = first?.newTab && { startsInTab: first.newTab };
  return { url: first?.url ?? folder, reports: false, menu: pages, ...startsInTab };
}

/** What to open for a launched package or tool; null when the course is no longer one. */
export function openingOf({ attempt, scorm, cmi5, lti }: LaunchResponse): PackageOpening | null {
  // Both times are the server's, so a device whose clock is wrong counts right too.
  const lasts = (expiresAt: string): number =>
    Date.parse(expiresAt) - Date.parse(attempt.lastActivityAt) - TIME_TO_SAVE_MS;
  if (scorm !== null) {
    const { playerUrl, menu, mayRecord, expiresAt } = scorm;
    const how = { form: null, readEveryMs: NOW_AND_THEN_MS, ownWindow: false };
    return { ...pagesOf(playerUrl, menu), ...how, mayRecord, lastsMs: lasts(expiresAt) };
  }
  if (cmi5 !== null) {
    const { launchUrl: url, launchMethod, expiresAt } = cmi5;
    const ownWindow = launchMethod === 'OwnWindow' || isElsewhere(url);
    const how = { reports: false, readEveryMs: SOON_MS, ownWindow, mayRecord: false };
    return { url, form: null, ...how, lastsMs: lasts(expiresAt) };
  }
  if (lti !== undefined) {
    // Never in a frame: many browsers keep a framed tool from its cookies, and then it cannot start.
    const form = { launch: lti.launchId, key: lti.startKey };
    const how = { reports: false, readEveryMs: NOW_AND_THEN_MS, ownWindow: true, mayRecord: false };
    return { url: lti.startUrl, form, ...how, lastsMs: TOOL_LASTS_MS };
  }
  return null;
}
