import { describe, expect, it } from 'vitest';
import type { LinkedContent } from '../../copy';
import { changesOf, itemValuesOf, type EditableItem } from '../item-values';

const LINK = {
  kind: 'link',
  url: 'https://learn.example.org/price',
  completionRule: 'on_open',
  activity: 'coach',
  openIn: 'tab',
} as const;
const VIDEO = {
  kind: 'video',
  url: 'https://media.example.org/a.mp4',
  file: null,
  durationSeconds: 125,
  completionPercent: 70,
} as const;
const COACH = { kind: 'coach', url: 'https://coach.example.org/', targetId: 'sales-1' } as const;
const item = (content: LinkedContent): EditableItem => ({
  title: 'Our pricing page',
  description: null,
  content,
});
/** The change the form sends after an edit. */
const edited = (content: LinkedContent, change: Partial<ReturnType<typeof itemValuesOf>>) => {
  const was = item(content);
  return changesOf(was, { ...itemValuesOf(was), ...change });
};

it('can be changed while it has a name from before that nobody can see', () => {
  const was = { ...item(COACH), title: '\u200b' };
  const typed = { ...itemValuesOf(was), description: 'New' };
  expect(changesOf(was, typed)).toMatchObject({ ok: true, body: { description: 'New' } });
});

describe('an item as the form shows it', () => {
  it.each([
    [LINK, { kind: 'link', url: LINK.url, activity: 'coach', openIn: 'tab' }],
    [VIDEO, { kind: 'video', url: VIDEO.url, minutes: '2', seconds: '5' }],
    [
      { ...VIDEO, durationSeconds: null },
      { minutes: '', seconds: '' },
    ],
    [COACH, { kind: 'coach', url: COACH.url, targetId: 'sales-1' }],
  ] as const)('reads %o', (content, values) => {
    expect(itemValuesOf(item(content))).toMatchObject({ title: 'Our pricing page', ...values });
  });
});

describe('what an edit sends', () => {
  it.each([LINK, VIDEO, COACH])('is nothing when nothing changed: %o', (content) => {
    expect(edited(content, {})).toEqual({ ok: true, body: null });
  });

  it('is only the title or the description when only that changed', () => {
    expect(edited(LINK, { title: ' Prices ' })).toEqual({ ok: true, body: { title: 'Prices' } });
    expect(edited(LINK, { description: 'New' })).toEqual({
      ok: true,
      body: { description: 'New' },
    });
  });

  it('keeps when a link is done, which the form does not ask', () => {
    const body = { content: { url: 'https://b.example.org/', completionRule: 'on_open' } };
    expect(edited(LINK, { url: 'https://b.example.org' })).toMatchObject({ ok: true, body });
  });

  it('lets only the learner say a framed link is done', () => {
    const body = { content: { openIn: 'frame', completionRule: 'on_confirm' } };
    expect(edited(LINK, { openIn: 'frame' })).toMatchObject({ ok: true, body });
  });

  it('keeps how much of a video to watch', () => {
    const body = { content: { durationSeconds: 180, completionPercent: 70 } };
    expect(edited(VIDEO, { minutes: '3', seconds: '0' })).toMatchObject({ ok: true, body });
  });

  it('is refused with the same words as a new item', () => {
    expect(edited(COACH, { targetId: '' })).toMatchObject({
      ok: false,
      errors: { targetId: expect.any(String) },
    });
  });
});
