import { MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { describe, expect, it } from 'vitest';
import { isStoredAs, type DraftItem } from '../draft';
import { ITEM_ERRORS } from '../editor-copy';
import { checkTool, nameOfTool, toolValuesOf, type ToolValues } from '../tool-lesson';

const COACH = '44444444-4444-4444-8444-444444444401';
const LINK = 'https://coach.example.org/call?id=7';
const typed = (changes: Partial<ToolValues> = {}): ToolValues => ({
  toolId: COACH,
  title: 'First call',
  url: LINK,
  ...changes,
});
const check = (values: ToolValues, was: DraftItem | null = null) =>
  checkTool({ values, tool: 'Practice coach', was, key: 'new-1' });
const added = (values: ToolValues) => {
  const checked = check(values);
  return checked.ok ? checked.item : checked.errors;
};

describe('a new lesson in an outside tool', () => {
  it('has the tool, the name and the link that were given', () => {
    expect(added(typed())).toEqual({
      key: 'new-1',
      id: null,
      started: false,
      title: 'First call',
      description: null,
      content: { kind: 'lti', toolId: COACH, url: LINK },
    });
  });

  it('is called as its tool, and starts where that does, when nothing else was typed', () => {
    const content = { kind: 'lti', toolId: COACH, url: '' };
    expect(added(typed({ title: '  ', url: ' ' }))).toMatchObject({
      title: 'Practice coach',
      content,
    });
    expect(nameOfTool(typed({ title: '' }), 'x'.repeat(300))).toHaveLength(MAX_TITLE_LENGTH);
    const most = 'x'.repeat(MAX_TITLE_LENGTH - 1);
    expect(nameOfTool(typed({ title: '' }), `${most}🧗`)).toBe(most);
  });

  it.each([
    ['no tool', { toolId: null }, { tool: true }],
    ['an invisible title', { title: '\u200b' }, { title: ITEM_ERRORS.title }],
    ['words for a link', { url: 'the call' }, { url: expect.stringContaining('https://') }],
    ['a link too long', { url: `${LINK}${'x'.repeat(5000)}` }, { url: expect.any(String) }],
  ])('is not taken with %s', (_, change, errors) => {
    expect(added(typed(change))).toEqual(errors);
  });
});

describe('a lesson in an outside tool that is changed', () => {
  const was: DraftItem = {
    key: 'a',
    id: 'a',
    title: 'First call',
    description: 'Ten minutes.',
    content: { kind: 'lti', toolId: COACH, url: LINK },
    started: true,
    libraryItemId: 'b',
  };

  it('is shown as it is, and keeps what is not asked', () => {
    expect(toolValuesOf(was)).toEqual(typed());
    expect(check(typed({ title: 'Second call' }), was)).toEqual({
      ok: true,
      item: { ...was, title: 'Second call' },
    });
  });

  it('keeps an invisible title only when it is unchanged', () => {
    const values = typed({ title: '\u200b', url: '' });
    expect(check(values, was)).toEqual({ ok: false, errors: { title: ITEM_ERRORS.title } });
    expect(check(values, { ...was, title: values.title })).toMatchObject({
      ok: true,
      item: { title: values.title, content: { url: '' } },
    });
  });

  it('is no longer the one from the library once it starts elsewhere', () => {
    const checked = check(typed({ url: '' }), was);
    expect(checked).toMatchObject({ ok: true, item: { content: { url: '' } } });
    expect(checked.ok && checked.item.libraryItemId).toBeUndefined();
  });
});

it('keeps the choice reference while a draft lesson is edited', () => {
  const choiceId = crypto.randomUUID();
  const result = check(typed({ choiceId }));
  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(toolValuesOf(result.item)).toMatchObject({ choiceId });
    expect(isStoredAs(result.item.content, { kind: 'lti', toolId: COACH, url: LINK })).toBe(true);
    expect(isStoredAs(result.item.content, { kind: 'lti', toolId: COACH, url: LINK + '2' })).toBe(
      false,
    );
    expect(result.item.content).toMatchObject({ choiceId, toolId: COACH, url: LINK });
  }
});

it('keeps a chosen link and the skills of an assessment together', () => {
  const skillIds = ['55555555-5555-4555-8555-555555555501'];
  const choiceId = '66666666-6666-4666-8666-666666666601';
  const result = check(typed({ choiceId, assessment: true, skillIds }));
  expect(result).toMatchObject({
    ok: true,
    item: { content: { choiceId, activity: 'assessment', skillIds } },
  });
  if (result.ok) {
    const stored = { kind: 'lti', toolId: COACH, url: LINK } as const;
    expect(toolValuesOf(result.item)).toMatchObject({ choiceId, assessment: true, skillIds });
    expect(isStoredAs(result.item.content, { ...stored, activity: 'assessment', skillIds })).toBe(
      true,
    );
    expect(isStoredAs(result.item.content, stored)).toBe(false);
  }
});
