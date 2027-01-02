import { type PackagePage, type ScormLaunch } from '@open-lms/contracts';
import { type ScormPackageRow } from '@open-lms/db';

interface Opening {
  package: Pick<ScormPackageRow, 'scormVersion' | 'mayRecord' | 'settings'>;
  /** The address of this launch on the content origin, ending in `/`. */
  at: string;
  expiresAt: Date;
  /** Whether a page of it has to be opened in a tab of its own. */
  isInTab: (href: string) => boolean;
}

const toPage =
  (isInTab: Opening['isInTab']) =>
  (page: PackagePage): PackagePage =>
    page.href !== undefined && isInTab(page.href) ? { ...page, newTab: true } : page;

/**
 * What the course page opens: our own page around SCORM, which keeps its results. A content package
 * has none to keep, so its pages are opened as they are, by the menu that comes along.
 */
export function openingOf({ package: played, at, expiresAt, isInTab }: Opening): ScormLaunch {
  const { scormVersion, mayRecord, settings } = played;
  const common = { scormVersion, mayRecord, expiresAt: expiresAt.toISOString() };
  return scormVersion === 'ims'
    ? {
        ...common,
        playerUrl: `${at}f/`,
        menu: (settings.menu as PackagePage[]).map(toPage(isInTab)),
      }
    : { ...common, playerUrl: at };
}
