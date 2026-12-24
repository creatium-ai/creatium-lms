import { devices, expect, test } from '@playwright/test';
import * as C from './parts/courses';
import { haveAdmin } from './parts/first-admin';
import * as L from './parts/lessons';
import * as K from './parts/packages';
import * as P from './parts/people';
import { bothSizes } from './parts/pictures';
import { havePerson } from './parts/roles';

const CORA: P.Someone = { first: 'Cora', last: 'Lind', email: 'cora.lind@example.test' };
const BROWSERS = [
  { name: 'Chromium', engine: 'chromium', who: CORA, looks: 'Desktop Chrome', prefs: {} },
  ...P.OTHER_BROWSERS,
] as const;
const STANDARDS = [
  ['scorm', 'SCORM package'],
  ['cmi5', 'cmi5 package'],
] as const;

// Each test makes its own person and course, so what fails elsewhere hides nothing here.
for (const { name, engine, who, looks, prefs } of BROWSERS) {
  for (const [standard, kind] of STANDARDS) {
    test(`${name}, ${standard}: leaves by the menu, comes back to the same page and finishes`, async ({
      browser,
      playwright,
    }) => {
      const title = `${who.first}'s ladders, ${standard}`;
      const admin = await haveAdmin(browser);
      await havePerson(admin, who);
      await K.uploadPackage(admin, title, standard);
      await K.publishUploaded(admin, title, kind);
      await C.enrol(admin, title, who);
      const own = await playwright[engine].launch({ firefoxUserPrefs: prefs });
      const page = await P.browserFor(own, who, devices[looks]);
      await P.signIn(page, who, '/learner');
      const scripts: string[] = [];
      page.on('request', (asked) => {
        if (new URL(asked.url()).pathname.startsWith('/_lms/')) {
          scripts.push(asked.url());
        }
      });
      await L.readHalf(page, title, `${who.first}-${standard}`);
      // One after another they made people on a slow connection wait: SCORM's player is one file.
      expect(scripts).toHaveLength(standard === 'scorm' ? 1 : 0);
      await L.leaveByMenu(page);
      await L.carryOnAndFinish(page, title);
      await bothSizes(page, `${who.first}-${standard}-finished`);
      await own.close();
      expect(P.problems).toEqual([]);
    });
  }
}
