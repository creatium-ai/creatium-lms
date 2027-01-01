import { describe, expect, it } from 'vitest';
import { contentAnswer } from '../../../../test/content-package';
import {
  cmi5Answer,
  CONTENT_ORIGIN,
  launchAnswer,
  LAUNCH_ID,
  ltiAnswer,
  scormAnswer,
} from '../../../../test/learning';
import { openingOf } from '../package-launch';

const ALMOST_TWELVE_HOURS = (12 * 60 - 1) * 60_000;

describe('what a launched package opens', () => {
  it('puts SCORM in a frame, which says how it is doing', () => {
    expect(openingOf(scormAnswer())).toEqual({
      url: `${CONTENT_ORIGIN}/s/launch/`,
      form: null,
      reports: true,
      readEveryMs: 30_000,
      ownWindow: false,
      mayRecord: false,
      lastsMs: ALMOST_TWELVE_HOURS,
    });
  });

  it('opens the first page of a content package, which reports nothing, with its menu', () => {
    const at = (path: string) => `${CONTENT_ORIGIN}/s/launch/f/${path}`;
    const menu = [
      { title: 'Fire', level: 1 },
      { title: 'Alarms', level: 2, href: 'fire/alarms.html?part=2#top' },
      { title: 'Exits', level: 2, href: 'fire/exits.html' },
    ];
    expect(openingOf(contentAnswer(menu))).toMatchObject({
      url: at('fire/alarms.html?part=2#top'),
      reports: false,
      ownWindow: false,
      menu: [
        { title: 'Fire', level: 1, url: null },
        { title: 'Alarms', level: 2, url: at('fire/alarms.html?part=2#top') },
        { title: 'Exits', level: 2, url: at('fire/exits.html') },
      ],
    });
  });

  it.each([
    'https://elsewhere.example.com/',
    '//elsewhere.example.com/',
    '../commit',
    '/s/other/',
    'javascript:alert(1)',
    'https://[',
  ])('makes no page of a menu line that leads out of the package: %s', (href) => {
    const menu = [
      { title: 'Out', level: 1, href },
      { title: 'In', level: 1, href: 'in.html' },
    ];
    const opening = openingOf(contentAnswer(menu));
    expect(opening?.url).toBe(`${CONTENT_ORIGIN}/s/launch/f/in.html`);
    expect(opening?.menu?.[0]).toEqual({ title: 'Out', level: 1, url: null });
  });

  it('puts cmi5 content of the package in a frame, which says nothing, so it is read often', () => {
    expect(openingOf(cmi5Answer())).toMatchObject({
      reports: false,
      readEveryMs: 5000,
      ownWindow: false,
      lastsMs: ALMOST_TWELVE_HOURS,
    });
  });

  it.each([
    ['that asks for a window of its own', cmi5Answer('OwnWindow')],
    ['on a site of its own', cmi5Answer('AnyWindow', 'https://lessons.example.com')],
  ])('gives cmi5 content %s a tab', (_what, answer) => {
    expect(openingOf(answer)).toMatchObject({ ownWindow: true });
  });

  it('gives an outside tool a tab, and what starts it in a form', () => {
    expect(openingOf(ltiAnswer())).toMatchObject({
      url: 'https://api.example.org/lti/start',
      form: { launch: LAUNCH_ID, key: 'start-key' },
      reports: false,
      readEveryMs: 30_000,
      ownWindow: true,
    });
  });

  it('opens nothing for another kind of course', () => {
    expect(openingOf(launchAnswer())).toBeNull();
  });
});
