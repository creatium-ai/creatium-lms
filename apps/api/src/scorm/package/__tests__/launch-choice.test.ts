import { expect, it } from 'vitest';
import { imported, withManifest } from './importing.js';
import { manifest12, SECOND_SCO } from './packages.js';

it('opens the default course outline even when a different one comes first', async () => {
  const preview = `<organization identifier="preview"><title>Preview</title>
    ${SECOND_SCO}
  </organization>`;
  const xml = manifest12().replace(
    '<organization identifier="org1">',
    `${preview}<organization identifier="org1">`,
  );
  const { launch } = await imported([...withManifest(xml), { name: 'two.html', data: 'Preview' }]);
  expect(launch).toMatchObject({ launchFile: 'index.html', title: 'Fire safety basics' });
});

it('keeps separate starting instructions for two lessons that use the same file', async () => {
  const review = `<item identifier="review" identifierref="res1" parameters="?mode=review">
    <title>Review</title><adlcp:datafromlms>unit=2</adlcp:datafromlms>
  </item>`;
  const xml = manifest12('index.html', review).replace(
    '</item>',
    '<adlcp:datafromlms>unit=1</adlcp:datafromlms></item>',
  );
  const { launch } = await imported(withManifest(xml));
  expect(launch.groups?.[0].lessons).toMatchObject([
    { launchHref: 'index.html', settings: { launchData: 'unit=1' } },
    { launchHref: 'index.html?mode=review', settings: { launchData: 'unit=2' } },
  ]);
});

it('applies the time limit and exit instruction only to the timed lesson', async () => {
  const timed = SECOND_SCO.replace(
    '</item>',
    `
    <adlcp:maxtimeallowed>00:15:00</adlcp:maxtimeallowed>
    <adlcp:timelimitaction>exit,message</adlcp:timelimitaction>
  </item>`,
  );
  const { launch } = await imported([
    ...withManifest(manifest12('index.html', timed)),
    { name: 'two.html', data: 'Quiz' },
  ]);
  expect(launch.groups?.[0].lessons).toMatchObject([
    { settings: { maxTimeAllowed: null, timeLimitAction: null } },
    { settings: { maxTimeAllowed: '00:15:00', timeLimitAction: 'exit,message' } },
  ]);
});
