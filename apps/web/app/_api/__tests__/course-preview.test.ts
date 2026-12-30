import { describe, expect, it, vi } from 'vitest';
import { COURSE_ID } from '../../../test/learning';
import { itemAnswer, ITEMS, outline } from '../../../test/outline';
import type { ApiCallContext } from '../call';
import {
  openPreviewItem,
  readPreviewCaptions,
  readPreviewOutline,
  readPreviewPage,
} from '../course-preview';

const at = { courseId: COURSE_ID, itemId: ITEMS.pricing };
const ITEM = `http://api.test/courses/${COURSE_ID}/preview/items/${ITEMS.pricing}`;

function api(body: unknown) {
  const send = vi.fn<typeof fetch>(async () => Response.json(body));
  const context: ApiCallContext = { token: 'abc', baseUrl: 'http://api.test', fetch: send };
  const sent = () => send.mock.calls.map(([to, init]) => `${init?.method} ${String(to)}`);
  return { context, sent };
}

describe('the preview of a course, on the API', () => {
  it('has addresses of its own, and none of a learner', async () => {
    const read = api(outline());
    expect(await readPreviewOutline(at, read.context)).toEqual({ ok: true, data: outline() });
    expect(read.sent()).toEqual([`GET http://api.test/courses/${COURSE_ID}/preview/outline`]);

    const open = api(itemAnswer());
    expect(await openPreviewItem(at, open.context)).toEqual({ ok: true, data: itemAnswer() });
    expect(open.sent()).toEqual([`POST ${ITEM}/open`]);

    const captions = { language: 'en', vtt: 'WEBVTT\n' };
    const words = api(captions);
    expect(await readPreviewCaptions({ ...at, language: 'en' }, words.context)).toEqual({
      ok: true,
      data: captions,
    });
    expect(words.sent()).toEqual([`GET ${ITEM}/captions/en`]);

    const page = { page: { type: 'doc', content: [{ type: 'package' }] } };
    const around = api(page);
    expect(await readPreviewPage(at, around.context)).toEqual({ ok: true, data: page });
    expect(around.sent()).toEqual([`GET ${ITEM}/page`]);
  });

  it('is not asked for anything but ids', async () => {
    const { context, sent } = api({});
    const wrong = { ...at, itemId: '../../me' };
    const answers = await Promise.all([
      readPreviewOutline({ courseId: '..' }, context),
      openPreviewItem(wrong, context),
      readPreviewPage(wrong, context),
      readPreviewCaptions({ ...wrong, language: 'en' }, context),
      readPreviewCaptions({ ...at, language: '../en' }, context),
    ]);
    expect(answers.map((answer) => !answer.ok && answer.failure.status)).toEqual(
      answers.map(() => 404),
    );
    expect(sent()).toEqual([]);
  });
});
