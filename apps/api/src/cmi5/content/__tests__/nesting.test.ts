import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorBody } from '@open-lms/contracts';
import { openPlayerWorld, type PlayerWorld } from '../../../scorm/__tests__/player-world.js';
import { type Au, seat, start } from '../../__tests__/cmi5-world.js';
import { isTooDeep, MAX_NESTING } from '../nesting.js';

const lists = (levels: number): string => '['.repeat(levels) + ']'.repeat(levels);
const objects = (levels: number): string => '{"a":'.repeat(levels) + '1' + '}'.repeat(levels);
const HOSTILE = 20_000;

describe('how deep JSON is nested', () => {
  it('counts lists and objects within each other, and nothing beside them', () => {
    expect(isTooDeep(JSON.parse(lists(MAX_NESTING)))).toBe(false);
    expect(isTooDeep(JSON.parse(objects(MAX_NESTING)))).toBe(false);
    expect(isTooDeep(JSON.parse(lists(MAX_NESTING + 1)))).toBe(true);
    expect(isTooDeep(JSON.parse(objects(MAX_NESTING + 1)))).toBe(true);
    expect(isTooDeep(Array.from({ length: MAX_NESTING * 2 }, () => [1]))).toBe(false);
    expect([1, 'a', null, undefined, {}].map(isTooDeep)).toEqual(Array(5).fill(false));
  });
});

describe('deeply nested JSON from content', () => {
  let w: PlayerWorld;
  beforeAll(async () => {
    w = await openPlayerWorld();
  });
  afterAll(() => w.close());

  const json = { 'content-type': 'application/json' };
  const course = async () => {
    const au = await start(w, await seat(w));
    await au.post(au.says('initialized'));
    return au;
  };
  /** A statement with `value` in an extension, whose values an LRS otherwise takes as they come. */
  const withExtension = (au: Au, value: string) => {
    const page = au.sawPage();
    const extensions = { ...page.context?.extensions, 'https://content.test/x': '@' };
    const text = JSON.stringify({ ...page, context: { ...page.context, extensions } });
    return { id: page.id, body: text.replace('"@"', value) };
  };
  const detailsOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error;

  it('refuses a statement in the words of any other that is not accepted', async () => {
    const au = await course();
    const { id, body } = withExtension(au, lists(HOSTILE));
    const refusals = [
      await au.send('post', 'statements', { body, headers: json }),
      await au.send('put', 'statements', { query: { statementId: id }, body, headers: json }),
    ];
    for (const refused of refusals) {
      expect(refused.status).toBe(400);
      expect(detailsOf(refused)).toMatchObject({
        code: 'validation_failed',
        message: 'The statements are not accepted',
        details: [{ message: expect.stringMatching(/^too-deep: /) as string }],
      });
    }
  });

  it('takes an extension that is as deep as real content makes one, also when sent again', async () => {
    const au = await course();
    const { body } = withExtension(au, objects(100));
    for (const _ of ['sent', 'sent again']) {
      expect((await au.send('post', 'statements', { body, headers: json })).status).toBe(200);
    }
  });

  it('refuses to put together a document that is nested too deeply', async () => {
    const au = await course();
    const send = (method: 'post' | 'put', body: string) =>
      au.send(method, 'activities/state', { query: au.state('progress'), body, headers: json });
    await send('put', '{"page":1}');
    const refused = await send('post', objects(HOSTILE));
    expect(refused.status).toBe(400);
    expect(detailsOf(refused)).toMatchObject({
      code: 'validation_failed',
      details: [{ path: 'body' }],
    });
    const kept = await au.send('get', 'activities/state', { query: au.state('progress') });
    expect(kept.body).toEqual({ page: 1 });
  });
});
