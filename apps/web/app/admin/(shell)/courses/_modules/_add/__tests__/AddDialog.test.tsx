import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anItem, moduleId, theModules } from '../../../../../../../test/modules';
import { renderInTheme } from '../../../../../../../test/render';
import { FORM_COPY as F } from '../../../_form/form-copy';
import { LINK_COPY } from '../../../_form/link-shown';
import { PACKAGE_COPY as P } from '../../../_package/package-copy';
import { applyChange } from '../../changes';
import { draftOf, FIRST_DRAFT, type Draft } from '../../draft';
import { EDITOR_COPY, ITEM_ERRORS, LIMIT_COPY } from '../../editor-copy';
import { ModulesEditor } from '../../ModulesEditor';
import { AddDialog } from '../AddDialog';
import { ASSIGNMENT_COPY as A, ASSIGNMENT_ERRORS } from '../../../_assignment/assignment-copy';
import { COLLECTION_COPY as L, COLLECTION_ERRORS } from '../../../_collection/collection-copy';
import {
  ADD_ASSIGNMENT,
  ADD_COPY as C,
  ADD_LABEL,
  ADD_FILLED,
  ADDRESS_ERRORS,
  ROW,
  SETTINGS_TEXT,
  TILE,
  TITLE,
} from '../add-copy';
import { EMPTY_ITEM } from '../../item-form';
import type { LinkedKind, Tiled } from '../choices';

const item = vi.hoisted(() => ({ addItemAction: vi.fn() }));
vi.mock('../../../_library/actions', () => item);
const library = vi.hoisted(() => ({ findItemsAction: vi.fn() }));
vi.mock('../../../_library/pick/actions', () => library);
vi.mock('../../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [{ name: 'desk-forest', src: '/one.webp', shows: 'One' }],
}));

const WATCH = 'https://www.youtube.com/watch?v=abcDEF123_-';
const FILE = 'https://files.example.org/talk.mp4';
const CALL = 'https://coach.example.org/call';
const CODE = `<iframe\nsrc="${CALL}?a=1&amp;b=2"\nonload="x()"></iframe>`;
const packages = { note: null, ready: vi.fn(), take: vi.fn(), read: vi.fn(), refresh: vi.fn() };
let latest: Draft = [];

function Held({ start }: { start: Draft }) {
  const [draft, setDraft] = useState(start);
  latest = draft;
  const apply = (change: Parameters<typeof applyChange>[1]) =>
    setDraft((now) => applyChange(now, change));
  return <ModulesEditor draft={draft} apply={apply} packages={packages} busy={false} />;
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
const tile = (kind: Tiled) => button(new RegExp(`^${TILE[kind].name}`));
const box = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const type = (name: string, value: string) => fireEvent.change(box(name), { target: { value } });
const LIBRARY_CARD = `${ROW.library} Use again`;
const flip = (name: string) => screen.getByRole('switch', { name });
const isOn = (name: string) => flip(name).getAttribute('aria-checked') === 'true';
const lessons = () => latest.flatMap(({ items }) => items);
const focused = () => document.activeElement;
const told = () => screen.getByRole('dialog').textContent;

async function open(start: Draft = FIRST_DRAFT, module = 'Module 1'): Promise<void> {
  renderInTheme(<Held start={start} />);
  await press(EDITOR_COPY.addItemTo(module));
}
async function openAt(kind: Tiled): Promise<void> {
  await open();
  await userEvent.click(tile(kind));
}

beforeEach(() => {
  vi.resetAllMocks();
  library.findItemsAction.mockResolvedValue({ kind: 'found', items: [], next: null });
});
afterEach(cleanup);

describe('the first step', () => {
  it('asks what is added, by the name of each kind and the format it comes in', async () => {
    await open();
    expect(screen.getByRole('dialog', { name: C.ask })).toBeTruthy();
    expect(focused()?.textContent).toBe(C.ask);
    // Its module has no name, so its place is said once.
    expect(screen.getByText('Module 1')).toBeTruthy();
    const tiles = [...document.querySelectorAll('[data-choice]')].map((one) => one.textContent);
    expect(tiles).toEqual([
      TILE.link.name,
      TILE.assessment.name,
      TILE.simulation.name,
      TILE.session.name,
      TILE.questions.name,
      TILE.collection.name,
      TILE.assignment.name,
      ROW.course,
      TILE.page.name + TILE.page.format,
      TILE.video.name + TILE.video.format,
      TILE.file.name + TILE.file.format,
      TILE.package.name + TILE.package.format,
      ROW.tool + 'Connected service',
      TILE.coach.name + TILE.coach.format,
      TILE.roleplay.name + TILE.roleplay.format,
      TILE.poll.name + TILE.poll.format,
      ROW.library + 'Use again',
    ]);
    expect(screen.queryByRole('textbox', { name: C.link })).toBeNull();
    expect(screen.queryByRole('button', { name: C.back })).toBeNull();
  });

  it('takes a classroom session, and has empty fields for the next one', async () => {
    await open();
    await press(new RegExp(`^${TILE.session.name}`));
    await press(ADD_FILLED.session);
    expect(screen.getByText(String(ITEM_ERRORS.title))).toBeTruthy();
    expect(lessons()).toEqual([]);
    type('Title', 'Meet the trainer');
    type('Short description', 'Practice in small groups.');
    await press(ADD_FILLED.session);
    expect(lessons()).toMatchObject([
      {
        title: 'Meet the trainer',
        description: 'Practice in small groups.',
        content: { kind: 'session' },
      },
    ]);
    expect(box('Title').value).toBe('');
  });

  it('knows the place of its module after a save, which makes every module anew', () => {
    const [basics, practice] = theModules().modules;
    const stored = { modules: [basics!, { ...practice!, title: 'Untitled' }] };
    const nothing = vi.fn();
    renderInTheme(
      <AddDialog
        draft={draftOf(stored)}
        module={draftOf(stored)[1]!}
        packages={packages}
        onSave={nothing}
        onRename={vi.fn()}
        onInto={nothing}
        onUploaded={nothing}
        onWrite={nothing}
        onClose={nothing}
        returnFocus={{ current: null }}
      />,
    );
    expect(screen.getByText('Module 2')).toBeTruthy();
    expect(screen.queryByText('Module 0')).toBeNull();
  });

  it('calls every card by all that is written on it, so it can be asked for by voice', async () => {
    await open();
    expect(button(`${TILE.coach.name} ${TILE.coach.format}`)).toBeTruthy();
    expect(button(`${ROW.tool} Connected service`)).toBeTruthy();
    expect(button(LIBRARY_CARD)).toBeTruthy();
  });

  it('takes a collection, and has empty fields for the next one', async () => {
    await open();
    await press(new RegExp(`^${TILE.collection.name}`));
    expect(screen.getByRole('dialog', { name: TITLE.collection })).toBeTruthy();
    await press(ADD_FILLED.collection);
    expect(screen.getByText(COLLECTION_ERRORS.title)).toBeTruthy();
    expect(screen.getByText(COLLECTION_ERRORS.label)).toBeTruthy();
    expect(lessons()).toEqual([]);

    type(L.title, 'Plants we know');
    type('Field 1', 'Plant');
    await press(ADD_FILLED.collection);
    expect(lessons()).toMatchObject([
      {
        title: 'Plants we know',
        content: {
          kind: 'collection',
          fields: [{ label: 'Plant', type: 'short_text', required: true }],
          seenBy: 'everyone',
          approval: false,
          entriesNeeded: 1,
        },
      },
    ]);
    expect(box(L.title).value).toBe('');
  });

  it('takes an assignment, and has empty fields for the next one', async () => {
    await open();
    await press(new RegExp(`^${TILE.assignment.name}`));
    expect(screen.getByRole('dialog', { name: TITLE.assignment })).toBeTruthy();
    await press(ADD_ASSIGNMENT);
    expect(screen.getByText(ASSIGNMENT_ERRORS.title)).toBeTruthy();
    expect(screen.getByText(ASSIGNMENT_ERRORS.instructions)).toBeTruthy();
    expect(lessons()).toEqual([]);

    type(A.title, 'Plan a talk');
    type(A.instructions, 'Ten minutes long.');
    await userEvent.click(screen.getByRole('checkbox', { name: 'A link' }));
    await press(ADD_ASSIGNMENT);
    expect(lessons()).toMatchObject([
      {
        title: 'Plan a talk',
        content: {
          kind: 'assignment',
          instructions: 'Ten minutes long.',
          accepts: ['text', 'link'],
        },
      },
    ]);
    expect(box(A.title).value).toBe('');
  });

  it.each([
    ['coach', C.link],
    ['video', C.link],
  ] as const)('goes to the fields of a %s, and back to its tile', async (kind, first) => {
    await openAt(kind);
    expect(screen.getByRole('dialog', { name: TITLE[kind] })).toBeTruthy();
    expect(focused()).toBe(box(first));
    await press(C.back);
    expect(screen.getByRole('dialog', { name: C.ask })).toBeTruthy();
    expect(focused()).toBe(tile(kind));
  });

  it('offers a single link for review and preserves the corrected name', async () => {
    await open();
    type('Paste a link or embed code', 'https://academy.example.org/coach/sales');
    await press('Add');
    expect(box('Name').value).toBe('Sales');
    type('Name', 'Sales coach');
    await press('Add lesson');
    expect(lessons().map((entry) => entry.title)).toEqual(['Sales coach']);
    expect(item.addItemAction).not.toHaveBeenCalled();
    expect(lessons()[0]?.content).toMatchObject({ kind: 'link', activity: 'coach' });
  });

  it.each(['tile', 'paste'] as const)(
    'adds once when six %s add clicks arrive before React renders',
    async (flow) => {
      const field = flow === 'tile' ? C.link : 'Paste a link or embed code';
      const name = flow === 'tile' ? ADD_LABEL.link : 'Add lesson';
      if (flow === 'tile') {
        await openAt('link');
      } else {
        await open();
      }
      type(field, 'https://example.org/guide');
      if (flow === 'paste') {
        await press('Add');
      }
      const submit = button(name);
      act(() => {
        for (let n = 0; n < 6; n += 1) {
          submit.click();
        }
      });
      expect(lessons()).toHaveLength(1);
      expect(screen.queryByRole('alert')).toBeNull();
      if (flow === 'tile') {
        expect(focused()).toBe(box(C.link));
      }
      type(field, 'https://example.org/another');
      if (flow === 'paste') {
        await press('Add');
      }
      await press(flow === 'tile' ? EDITOR_COPY.added : name);
      expect(lessons()).toMatchObject([
        { content: { url: 'https://example.org/guide' } },
        { content: { url: 'https://example.org/another' } },
      ]);
    },
  );

  it('only saves a requested copy and keeps both forms intact if the library refuses', async () => {
    item.addItemAction
      .mockResolvedValueOnce({ kind: 'failed' })
      .mockResolvedValueOnce({ kind: 'added' });
    await open();
    type('Paste a link or embed code', 'https://example.org/sales');
    await press('Add');
    const also = screen.getByRole('checkbox', { name: 'Also save to library' });
    await userEvent.click(also);
    await press('Add lesson');
    await screen.findByRole('alert');
    expect(lessons()).toHaveLength(0);
    expect(box('Name').value).toBe('Sales');
    await press('Add lesson');
    await waitFor(() => expect(lessons()).toHaveLength(1));
    expect(item.addItemAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Sales', url: 'https://example.org/sales' }),
    );
  });

  it('puts focus on the title of a step that starts with no field', async () => {
    await openAt('package');
    expect(focused()?.textContent).toBe(TITLE.package);
    await press(C.back);
    await press(LIBRARY_CARD);
    expect(focused()?.textContent).toBe(TITLE.library);
    await press(C.back);
    expect(focused()).toBe(button(LIBRARY_CARD));
  });

  it('keeps the search in the library for a look at another step', async () => {
    await open();
    await press(LIBRARY_CARD);
    const search = screen.getByRole<HTMLInputElement>('searchbox');
    await userEvent.type(search, 'price');
    await press(C.back);
    await press(LIBRARY_CARD);
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('price');
  });
});

describe('a lesson by its link or embed code', () => {
  it.each(['coach', 'roleplay', 'assessment', 'simulation'] as const)(
    'is saved as a %s, opened as before',
    async (kind) => {
      await openAt(kind);
      type(C.link, CALL);
      type(C.name, 'First call');
      expect(told()).toContain(`${TILE[kind].name}, link`);
      expect(told()).toContain('First call, in Module 1');
      await press(ADD_LABEL[kind]);
      expect(lessons()).toMatchObject([
        {
          title: 'First call',
          content: { kind: 'link', url: CALL, activity: kind, completionRule: 'on_confirm' },
        },
      ]);
      expect(lessons()[0]?.content).not.toHaveProperty('openIn');
    },
  );

  it('is saved without a label as a web page', async () => {
    await openAt('link');
    type(C.link, 'https://example.org/guide.pdf');
    await press(ADD_LABEL.link);
    expect(lessons()[0]).toMatchObject({ title: 'example.org/guide.pdf', description: null });
    expect(lessons()[0]?.content).toEqual({
      kind: 'link',
      url: 'https://example.org/guide.pdf',
      completionRule: 'on_confirm',
    });
  });

  it('takes an embed code in the field of the link, and keeps only the address in it', async () => {
    await openAt('coach');
    await userEvent.click(box(C.link));
    await userEvent.paste(CODE);
    // The same field, so what is typed next still goes there.
    expect(focused()).toBe(box(C.embed));
    expect(box(C.embed).value).toBe(`${CALL}?a=1&b=2`);
    expect(told()).toContain(`${C.recognized} ${C.keeps}`);
    expect(told()).toContain('Coach, embed code');
    await userEvent.click(flip(C.mayRecord));
    await press(ADD_LABEL.coach);
    expect(lessons()[0]?.content).toEqual({
      kind: 'link',
      url: `${CALL}?a=1&b=2`,
      completionRule: 'on_confirm',
      activity: 'coach',
      openIn: 'frame',
      mayRecord: true,
    });
  });

  it.each(['coach', 'roleplay'] as const)(
    'asks for the microphone of a %s right under its link, and starts without it',
    async (kind) => {
      await openAt(kind);
      await userEvent.click(box(C.link));
      await userEvent.paste(CODE);
      expect(isOn(C.mayRecord)).toBe(false);
      expect(told()).toContain(C.mayRecordHint);
      const { DOCUMENT_POSITION_FOLLOWING: after } = Node;
      const name = box(C.name);
      expect(box(C.embed).compareDocumentPosition(flip(C.mayRecord)) & after).toBeTruthy();
      expect(flip(C.mayRecord).compareDocumentPosition(name) & after).toBeTruthy();
      await press(ADD_LABEL[kind]);
      expect(lessons()[0]?.content).not.toHaveProperty('mayRecord');
    },
  );

  it('keeps what was typed on each side of the switch', async () => {
    await openAt('coach');
    type(C.link, CALL);
    await press(C.embed);
    expect(box(C.embed).value).toBe('');
    expect(button(C.embed).getAttribute('aria-pressed')).toBe('true');
    await press(C.link);
    expect(box(C.link).value).toBe(CALL);
  });

  it('asks for the microphone only where it can be used', async () => {
    await openAt('assessment');
    await userEvent.click(box(C.link));
    await userEvent.paste(CODE);
    expect(box(C.embed).value).toContain(CALL);
    expect(screen.queryByRole('switch', { name: C.mayRecord })).toBeNull();
    await press(C.back);
    await userEvent.click(tile('simulation'));
    expect(isOn(C.mayRecord)).toBe(false);
    expect(told()).not.toContain(C.mayRecordHint);
  });

  it.each<[LinkedKind, string, string]>([
    ['coach', '', ADDRESS_ERRORS.link],
    ['link', 'guide', ADDRESS_ERRORS.scheme],
    ['roleplay', '<iframe title="A roleplay"></iframe>', ADDRESS_ERRORS.code],
  ])('is not added as a %s at "%s", which says what to do', async (kind, address, words) => {
    await openAt(kind);
    type(C.link, address);
    await press(ADD_LABEL[kind]);
    expect(screen.getByText(words)).toBeTruthy();
    await waitFor(() => expect(focused()?.id).toBe('course-url'));
    expect(lessons()).toEqual([]);
    // What was wrong is about this step, not about the next one.
    await press(C.back);
    await userEvent.click(tile('assessment'));
    expect(screen.queryByText(words)).toBeNull();
  });
});

it('says what was wrong with an address until another one is typed', async () => {
  await openAt('coach');
  await press(ADD_LABEL.coach);
  expect(screen.getByText(ADDRESS_ERRORS.link)).toBeTruthy();
  type(C.name, 'First call');
  expect(screen.getByText(ADDRESS_ERRORS.link)).toBeTruthy();
  type(C.link, CALL);
  expect(screen.queryByText(ADDRESS_ERRORS.link)).toBeNull();
});

it('takes an address without its https://, and plays a video in the course all the same', async () => {
  await openAt('video');
  type(C.link, WATCH.replace('https://', ''));
  await press(ADD_LABEL.video);
  expect(lessons()[0]?.content).toMatchObject({ url: WATCH, openIn: 'frame' });
});

it.each(['', 'https://'])(
  'has the settings of a video file at an address with "%s"',
  async (scheme) => {
    await openAt('video');
    type(C.link, `${scheme}files.example.org/talk.mp4`);
    expect(told()).toContain(SETTINGS_TEXT.file(EMPTY_ITEM.percent));
    expect(box(C.link)).toHaveProperty('value', `${scheme}files.example.org/talk.mp4`);
    await press(ADD_LABEL.video);
    const content = { kind: 'video', url: 'https://files.example.org/talk.mp4' };
    expect(lessons()[0]?.content).toMatchObject(content);
  },
);

describe('"Change"', () => {
  it('sets where it opens, when it is done and what is said about it', async () => {
    await openAt('link');
    type(C.link, 'https://lessons.example.org/1');
    expect(screen.queryByRole('switch', { name: LINK_COPY.frame })).toBeNull();
    await press(C.change);
    await userEvent.click(screen.getByRole('radio', { name: F.onOpen }));
    expect(told()).toContain('Opens in a new tab. Done when the learner opens it.');
    type('Description', 'Read this first.');
    await userEvent.click(flip(LINK_COPY.frame));
    // Nothing tells whether a frame shows anything, so only the learner can say so.
    expect(screen.queryByRole('radio', { name: F.onOpen })).toBeNull();
    await userEvent.click(flip(LINK_COPY.frame));
    await press(C.hide);
    await press(ADD_LABEL.link);
    expect(lessons()[0]).toMatchObject({
      description: 'Read this first.',
      content: { completionRule: 'on_open' },
    });
  });

  it('opens by itself for something to put right in it', async () => {
    await openAt('video');
    type(C.link, FILE);
    await press(C.change);
    type(F.percent, '0');
    await press(C.hide);
    await press(ADD_LABEL.video);
    await waitFor(() => expect(focused()).toBe(box(F.percent)));
  });
});

describe('a video', () => {
  it('plays on the course page at an address that can, unless its author turns that off', async () => {
    await openAt('video');
    type(C.link, WATCH);
    expect(told()).toContain('Opens inside the course.');
    expect(screen.queryByRole('textbox', { name: F.minutes })).toBeNull();
    await press(C.change);
    expect(isOn(LINK_COPY.frame)).toBe(true);
    // A page of videos is no file, so that is not asked.
    expect(screen.queryByRole('switch', { name: C.isFile })).toBeNull();
    await userEvent.click(flip(LINK_COPY.frame));
    type(C.link, `${WATCH}&t=90`);
    await press(ADD_LABEL.video);
    expect(lessons()[0]?.content).toEqual({
      kind: 'link',
      url: `${WATCH}&t=90`,
      activity: 'video',
      completionRule: 'on_confirm',
    });
    // That choice was for the lesson just added.
    type(C.link, WATCH);
    expect(isOn(LINK_COPY.frame)).toBe(true);
  });

  it('asks for its length under the link of a file, and is saved as a file', async () => {
    await openAt('video');
    type(C.link, FILE);
    type(F.minutes, '4');
    type(F.seconds, '10');
    expect(told()).toContain('Done when 90% is watched.');
    await press(ADD_LABEL.video);
    expect(lessons()[0]?.content).toEqual({
      kind: 'video',
      url: FILE,
      file: null,
      durationSeconds: 250,
      completionPercent: 90,
    });
  });

  it('can be said to be a file where its address does not tell', async () => {
    await openAt('video');
    type(C.link, 'https://files.example.org/v/12');
    await press(C.change);
    await userEvent.click(flip(C.isFile));
    type(F.minutes, '1');
    await press(ADD_LABEL.video);
    expect(lessons()[0]?.content).toMatchObject({ kind: 'video', durationSeconds: 60 });
  });
});

describe('one after the other', () => {
  it('goes on with the same kind, says what went in, and starts empty', async () => {
    await openAt('coach');
    type(C.link, CALL);
    type(C.name, 'First call');
    await userEvent.dblClick(button(ADD_LABEL.coach));
    // The second press of a double click adds nothing, and nothing is said to be missing.
    expect(lessons()).toHaveLength(1);
    expect(screen.queryByText(ADDRESS_ERRORS.link)).toBeNull();
    expect(button(EDITOR_COPY.added)).toBeTruthy();
    expect([focused(), box(C.link).value, box(C.name).value]).toEqual([box(C.link), '', '']);
    expect(told()).toContain('First call added to Module 1.');
    type(C.link, `${CALL}/2`);
    expect(told()).not.toContain('First call added');
    await press(EDITOR_COPY.added);
    expect(lessons().map(({ title }) => title)).toEqual(['First call', 'coach.example.org/call/2']);
    await press(EDITOR_COPY.done);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('asks again once the button no longer says "Added"', async () => {
    await openAt('coach');
    type(C.link, CALL);
    await press(ADD_LABEL.coach);
    await screen.findByRole('button', { name: ADD_LABEL.coach }, { timeout: 3000 });
    await press(ADD_LABEL.coach);
    expect(screen.getByText(ADDRESS_ERRORS.link)).toBeTruthy();
  });

  it('can be done from the first step too', async () => {
    await openAt('coach');
    type(C.link, CALL);
    await press(ADD_LABEL.coach);
    await press(C.back);
    expect(told()).toContain('coach.example.org/call added to Module 1.');
    await press(EDITOR_COPY.done);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('the module it goes to', () => {
  it('is the one it was opened from, and can be another', async () => {
    await open(draftOf(theModules()), 'Practice');
    await userEvent.click(tile('coach'));
    const into = screen.getByRole('combobox', { name: EDITOR_COPY.into });
    expect(into.textContent).toContain('Practice');
    type(C.link, CALL);
    await userEvent.click(into);
    await userEvent.click(screen.getByRole('option', { name: /The basics/ }));
    expect(told()).toContain('coach.example.org/call, in The basics');
    await press(ADD_LABEL.coach);
    expect(latest[0]?.items.at(-1)?.content).toMatchObject({ url: CALL });
  });

  it('takes no more once it is full, and says why', async () => {
    const items = Array.from({ length: 99 }, (_, at) => anItem(at + 1, `Item ${at + 1}`));
    await open(draftOf({ modules: [{ id: moduleId(1), title: 'Long', items }] }), 'Long');
    await userEvent.click(tile('coach'));
    type(C.link, CALL);
    await press(ADD_LABEL.coach);
    expect(told()).toContain(LIMIT_COPY.module);
    expect(button(EDITOR_COPY.added)).toHaveProperty('disabled', true);
    await press(C.back);
    expect(tile('page')).toHaveProperty('disabled', true);
    await userEvent.click(tile('package'));
    expect(screen.queryByRole('button', { name: P.choose })).toBeNull();
    expect(told()).not.toContain(C.startsAtOnce);
    // In the bar at the bottom, and in the step for a low screen, where that bar is hidden.
    expect(told().split(LIMIT_COPY.module)).toHaveLength(3);
  });
});
