import { type PackagePage } from '@open-lms/contracts';
import { fileOfHref } from '@open-lms/db';
import { scorm } from '@open-lms/standards';
import { refuseManifest } from './manifest-text.js';
import { type PackageLaunch } from './manifest.js';
import { refuse } from './problems.js';
import { shortTitle } from './title.js';

/** The whole menu is in the answer to every launch. */
const MAX_MENU = 1000;
const UNNAMED = 'Untitled page';

interface Entry {
  page: PackagePage;
  identifier: string;
}

/** Its pages in order. What is hidden has no line of its own, and what is under it moves up. */
function menuOf(items: readonly scorm.ImsItem[], level = 1): Entry[] {
  return items.flatMap(({ identifier, title, isVisible, launchHref, children }) => {
    const under = menuOf(children, isVisible ? level + 1 : level);
    if (!isVisible || (launchHref === null && under.length === 0)) {
      return under;
    }
    const page = {
      title: shortTitle(title) || UNNAMED,
      level,
      ...(launchHref !== null && { href: launchHref }),
    };
    return [{ page, identifier }, ...under];
  });
}

const isPage = (entry: Entry): entry is Entry & { page: { href: string } } =>
  entry.page.href !== undefined;

function launchOf({ manifest, warnings }: Extract<scorm.ImsManifestResult, { ok: true }>) {
  const { organizations, defaultOrganizationId } = manifest;
  const chosen = organizations.find(({ identifier }) => identifier === defaultOrganizationId);
  const { title, items } = chosen ?? organizations[0];
  const menu = menuOf(items);
  const pages = menu.filter(isPage);
  if (pages.length === 0) {
    return refuse('manifest_invalid', 'Every page of the package is hidden');
  }
  if (menu.length > MAX_MENU) {
    return refuse('too_many_lessons', `The menu of a package can have at most ${MAX_MENU} lines`);
  }
  const [{ page, identifier }] = pages;
  return {
    title: shortTitle(title || page.title),
    itemIdentifier: identifier,
    launchFile: fileOfHref(page.href),
    launchHref: page.href,
    settings: { scormVersion: 'ims', menu: menu.map((entry) => entry.page) },
    warnings: [...new Set(warnings.map(({ code }) => code))],
    menuFiles: [...new Set(pages.map((entry) => fileOfHref(entry.page.href)))],
  } satisfies PackageLaunch;
}

/**
 * An IMS content package: one lesson that opens with the menu of its pages. Nothing in it reports,
 * so no score ever comes of it. Undefined for a manifest of another standard.
 */
export function readContentPackage(xml: string, maxLength: number): PackageLaunch | undefined {
  const result = scorm.readImsManifest(xml, { maxLength });
  if (result.ok) {
    return launchOf(result);
  }
  const errors = result.problems.filter(({ severity }) => severity === 'error');
  return errors.some(({ code }) => code === 'not-ims-content')
    ? undefined
    : refuseManifest(errors, 'imsmanifest.xml', maxLength);
}
