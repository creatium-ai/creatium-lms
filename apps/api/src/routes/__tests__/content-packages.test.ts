import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseModules,
  ErrorBody,
  LaunchResponse,
  MyCourse,
  ScormPackage,
  UploadedScormItem,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  askPreview,
  draft,
  load,
  openPreviewWorld,
  preview,
} from '../../scorm/preview/__tests__/preview-world.js';
import {
  commit,
  newCourse,
  packageZip,
  play,
  playable,
  type PlayerWorld,
  sessionOf,
  upload,
} from '../../scorm/__tests__/player-world.js';
import { buildZip, type ZipEntrySpec } from '../../scorm/package/__tests__/zip-builder.js';

const MANIFEST = `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="handbook" xmlns="http://www.imsglobal.org/xsd/imscp_v1p1">
  <metadata><schema>IMS Content</schema><schemaversion>1.1.3</schemaversion></metadata>
  <organizations default="menu"><organization identifier="menu"><title>Safety handbook</title>
    <item identifier="start" identifierref="one"><title>Start here</title></item>
    <item identifier="fire"><title>Fire</title>
      <item identifier="alarms" identifierref="two"><title>Alarms</title></item>
    </item>
  </organization></organizations>
  <resources>
    <resource identifier="one" type="webcontent" href="index.html"><file href="index.html"/></resource>
    <resource identifier="two" type="webcontent" href="fire/alarms.html"/>
  </resources>
</manifest>`;
const PAGES: ZipEntrySpec[] = [
  { name: 'index.html', data: '<h1>Start here</h1>' },
  { name: 'fire/alarms.html', data: '<h1>Alarms</h1>' },
];
const MENU = [
  { title: 'Start here', level: 1, href: 'index.html' },
  { title: 'Fire', level: 1 },
  { title: 'Alarms', level: 2, href: 'fire/alarms.html' },
];
const handbook = (manifest = MANIFEST, pages = PAGES) =>
  buildZip([{ name: 'imsmanifest.xml', data: manifest }, ...pages]);

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPreviewWorld();
});
afterAll(() => w.close());

const send = (courseId: string, zip = handbook()) =>
  w.author.upload(`/courses/${courseId}/scorm-package`, zip);

describe('a content package', () => {
  it('opens with its menu, is done at once and has no score', async () => {
    const { courseId, learner } = await playable(w, handbook());
    const course = await w.author.call('get', `/courses/${courseId}`);
    expect(course.body).toMatchObject({ content: { kind: 'scorm', untracked: true } });
    const before = MyCourse.parse((await learner.call('get', `/me/courses/${courseId}`)).body);
    expect(before.course.completion).toEqual({ rule: 'on_open' });

    const res = await learner.call('post', `/me/courses/${courseId}/launch`);
    const { scorm, attempt } = LaunchResponse.parse(res.body);
    expect(scorm).toMatchObject({ scormVersion: 'ims', menu: MENU });
    expect(attempt).toMatchObject({ progress: 1, completedAt: expect.any(String) as string });

    const at = new URL('fire/alarms.html', scorm?.playerUrl);
    const page = await request(w.content).get(at.pathname).set('host', at.hostname);
    expect([page.status, page.text]).toEqual([200, '<h1>Alarms</h1>']);
    expect(page.headers['content-security-policy']).toContain('frame-ancestors');

    const after = MyCourse.parse((await learner.call('get', `/me/courses/${courseId}`)).body);
    expect(after.state).toBe('completed');
    const { scormAttempts } = schema;
    const stored = await w.db
      .select()
      .from(scormAttempts)
      .where(eq(scormAttempts.attemptId, attempt.attemptId));
    expect(stored).toMatchObject([{ scoreRaw: null, scoreScaled: null, success: 'unknown' }]);
  });

  const withPdf = (first: boolean) => {
    const manifest = MANIFEST.replaceAll(first ? 'index.html' : 'fire/alarms.html', 'Plan%201.PDF');
    return handbook(manifest, [...PAGES, { name: 'Plan 1.PDF', data: '%PDF-1.7' }]);
  };

  it('says which of its pages open in a tab, by the type they are sent with', async () => {
    const { courseId, learner } = await playable(w, withPdf(false));
    const res = await learner.call('post', `/me/courses/${courseId}/launch`);
    const { scorm, attempt } = LaunchResponse.parse(res.body);
    const [first, heading] = MENU;
    const pdf = { title: 'Alarms', level: 2, href: 'Plan%201.PDF', newTab: true };
    expect(scorm?.menu).toEqual([first, heading, pdf]);
    expect(attempt.completedAt).not.toBeNull();
    const shown = await askPreview(w, await draft(w, withPdf(false)));
    expect(shown.body).toMatchObject({ scorm: { menu: [first, heading, pdf] } });
  });

  it('that starts with one of those is done once that was opened, and not before', async () => {
    const { courseId, learner } = await playable(w, withPdf(true));
    const stateNow = async () =>
      MyCourse.parse((await learner.call('get', `/me/courses/${courseId}`)).body).state;
    const res = await learner.call('post', `/me/courses/${courseId}/launch`);
    const { scorm, attempt } = LaunchResponse.parse(res.body);
    expect(scorm?.menu?.[0]).toMatchObject({ newTab: true });
    expect(attempt).toMatchObject({ progress: 0, completedAt: null });
    const at = new URL('Plan%201.PDF', scorm?.playerUrl);
    await request(w.content).head(at.pathname).set('host', at.hostname);
    expect(await stateNow()).toBe('in_progress');
    const page = await request(w.content).get(at.pathname).set('host', at.hostname);
    expect([page.status, page.headers['content-type']]).toEqual([200, 'application/pdf']);
    expect(await stateNow()).toBe('completed');
  });

  it('takes no result from its pages, as nothing in it may report', async () => {
    const at = await playable(w, handbook());
    const played = await play(at);
    played.path = played.path.replace(/f\/$/, '');
    expect((await sessionOf(w, played)).status).toBe(404);
    const sent = await commit(w, played, 0, { 'cmi.core.score.raw': '90' });
    expect(sent.status).toBe(404);
  });

  it('is one lesson of a module, and says so to its author', async () => {
    const courseId = await newCourse(w);
    const modules = [{ title: 'Practice', items: [] }];
    const put = await w.author.call('put', `/courses/${courseId}/modules`, {
      revision: 0,
      modules,
    });
    const [{ id }] = CourseModules.parse(put.body).modules;
    const path = `/courses/${courseId}/modules/${id}/scorm-package`;
    const res = await w.author.upload(path, handbook(), undefined, 'post');
    const { course } = UploadedScormItem.parse(res.body);
    expect(course.modules[0].items).toMatchObject([
      { title: 'Safety handbook', content: { kind: 'scorm', untracked: true } },
    ]);
    // A save of the course says nothing of its rule, and does not change it.
    const [module] = course.modules;
    const items = module.items.map((item) => ({ id: item.id, title: 'Our handbook' }));
    const saved = await w.author.call('put', `/courses/${courseId}/modules`, {
      revision: course.revision,
      modules: [{ id: module.id, title: module.title, items }],
    });
    expect(CourseModules.parse(saved.body).modules[0].items).toMatchObject([
      { title: 'Our handbook', content: { kind: 'scorm', untracked: true } },
    ]);
  });

  it('plays with its menu in the preview of a course', async () => {
    const courseId = await draft(w, handbook());
    const opened = await askPreview(w, courseId);
    expect(opened.body).toMatchObject({ scorm: { scormVersion: 'ims', menu: MENU } });
    const page = await load(w, await preview(w, courseId), 'index.html');
    expect([page.status, page.text]).toEqual([200, '<h1>Start here</h1>']);
  });

  it('gives way to a SCORM package, and comes back, before anyone has started', async () => {
    const courseId = await newCourse(w);
    const ruleNow = async () =>
      (await w.author.call('get', `/courses/${courseId}`)).body as { content: object };
    expect((await send(courseId)).status).toBe(201);
    expect(await ruleNow()).toMatchObject({ content: { untracked: true } });
    await upload(w, courseId, packageZip());
    expect((await ruleNow()).content).toEqual({ kind: 'scorm' });
    const back = await send(courseId);
    expect(ScormPackage.parse(back.body).scormVersion).toBe('ims');
    expect(await ruleNow()).toMatchObject({ content: { untracked: true } });
  });

  it.each([
    ['a page it names that is not in it', MANIFEST, PAGES.slice(0, 1), 'launch_file_missing'],
    [
      'another standard',
      MANIFEST.replace('IMS Content', 'IMS Common Cartridge'),
      PAGES,
      'manifest_invalid',
    ],
    [
      'a way out of its folder',
      MANIFEST,
      [...PAGES, { name: '../x.html', data: '' }],
      'unsafe_path',
    ],
  ])('is refused for %s', async (_what, manifest, pages, problem) => {
    const res = await send(await newCourse(w), handbook(manifest, pages));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(ErrorBody.parse(res.body))).toContain(problem);
  });
});
