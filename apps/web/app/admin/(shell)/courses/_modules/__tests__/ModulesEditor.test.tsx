import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { FIELD_ERRORS, FORM_COPY as F } from '../../_form/form-copy';
import { LINK_COPY } from '../../_form/link-shown';
import type { LibraryPick } from '../../_library/pick/find-items';
import { PACKAGE_COPY as P } from '../../_package/package-copy';
import { applyChange } from '../changes';
import { draftOf, FIRST_DRAFT, savedOf, type Draft } from '../draft';
import { EDITOR_COPY as C, LIMIT_COPY } from '../editor-copy';
import { ModulesEditor, type ModulesEditorProps } from '../ModulesEditor';
import type { PackageHost } from '../usePackageItem';

const library = vi.hoisted(() => ({ findItemsAction: vi.fn() }));
vi.mock('../../_library/pick/actions', () => library);
vi.mock('../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [{ name: 'desk-forest', src: '/one.webp', shows: 'One' }],
}));

const packages: PackageHost = {
  note: null,
  ready: vi.fn(),
  take: vi.fn(),
  read: vi.fn(),
};
const GUIDE: LibraryPick = {
  id: 'library-1',
  title: 'Sales guide',
  description: 'Read this first.',
  content: { kind: 'link', url: 'https://example.org/guide', completionRule: 'on_confirm' },
  thumbnailUrl: null,
};
let latest: Draft = [];

function Held({ start, ...props }: { start: Draft } & Partial<ModulesEditorProps>) {
  const [draft, setDraft] = useState(start);
  latest = draft;
  const apply: ModulesEditorProps['apply'] = (change) =>
    setDraft((now) => applyChange(now, change));
  return <ModulesEditor draft={draft} apply={apply} packages={packages} busy={false} {...props} />;
}

const show = (start = draftOf(theModules()), props: Partial<ModulesEditorProps> = {}) =>
  renderInTheme(<Held start={start} {...props} />);
type SavedItem = ReturnType<typeof anItem>;
/** One module with these lessons. */
const opened = (...items: SavedItem[]) =>
  draftOf({ modules: [{ id: moduleId(1), title: 'One', items }] });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => userEvent.click(button(name));
const type = (name: RegExp, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const fromMenu = async (menu: string, entry: string) => {
  await press(menu);
  await userEvent.click(screen.getByRole('menuitem', { name: entry }));
};
/** The dialog for a new item, on the tab where it is typed. */
const openNew = async (module: string) => {
  await press(C.addItemTo(module));
  await userEvent.click(screen.getByRole('tab', { name: C.fromNew }));
};
/** "The basics: Why price comes up, Data safety", for each module. */
const outline = () =>
  latest.map(({ title, items }) => `${title}: ${items.map((item) => item.title).join(', ')}`);
const said = () => screen.getAllByRole('status').at(0)?.textContent;
const name = (place: number) => screen.getByRole('textbox', { name: C.moduleName(place) });

beforeEach(() => {
  vi.resetAllMocks();
  library.findItemsAction.mockResolvedValue({ kind: 'found', items: [GUIDE], next: null });
});
afterEach(cleanup);

describe('the page as the server draws it, where nothing would hear a press', () => {
  const pressable = (html: string) => {
    const drawn = document.createElement('div');
    drawn.innerHTML = html;
    return [...drawn.querySelectorAll('button')].filter(({ disabled }) => !disabled);
  };

  it.each([
    ['with lessons', draftOf(theModules())],
    ['with nothing in it yet', FIRST_DRAFT],
  ])('has no button that can be pressed in a course %s', (_name, start) => {
    const page = <MakerProvider>{<Held start={start} />}</MakerProvider>;
    expect(pressable(renderToString(page)).map((each) => each.textContent)).toEqual([]);
  });

  it('can be used once it runs', () => {
    show();
    const add = screen.getAllByRole<HTMLButtonElement>('button', { name: /^Add lesson/ });
    expect(add.map(({ disabled }) => disabled)).toEqual(add.map(() => false));
  });
});

describe('the modules', () => {
  it('get a new one at the end, with its name ready to be typed', async () => {
    show();
    await press(C.newModule);
    expect(outline().at(-1)).toBe('Untitled: ');
    await waitFor(() => expect(document.activeElement).toBe(name(3)));
    await userEvent.keyboard('Next steps');
    expect(outline().at(-1)).toBe('Next steps: ');
  });

  it('let the first name typed take the place of Untitled', async () => {
    show(FIRST_DRAFT);
    await userEvent.click(name(1));
    await userEvent.keyboard('Next steps');
    expect(outline()).toEqual(['Next steps: ']);
  });

  it('keep a name someone gave when its field is pressed', async () => {
    show();
    await userEvent.click(name(1));
    await userEvent.keyboard(' again');
    expect(outline().at(0)).toMatch(/^The basics again: /);
  });

  it('go back to Untitled when a name is left empty', () => {
    show();
    fireEvent.change(name(1), { target: { value: ' ' } });
    fireEvent.blur(name(1));
    expect((name(1) as HTMLInputElement).value).toBe('Untitled');
  });

  it('move by their menu, which keeps the focus and says where they are', async () => {
    show();
    const menu = C.moduleActions(1, 'The basics');
    await press(menu);
    const up = screen.getByRole('menuitem', { name: C.up });
    expect(up.getAttribute('aria-disabled')).toBe('true');
    await userEvent.click(screen.getByRole('menuitem', { name: C.down }));
    expect(outline()[1]).toMatch(/^The basics/);
    expect(document.activeElement).toBe(button(C.moduleActions(2, 'The basics')));
    expect(said()).toBe('The basics is now module 2 of 2.');
  });

  it('are removed at once when empty, and after a question when not', async () => {
    show();
    await fromMenu(C.moduleActions(2, 'Practice'), C.remove);
    expect(outline()).toHaveLength(1);
    await fromMenu(C.moduleActions(1, 'The basics'), C.remove);
    const question = within(screen.getByRole('alertdialog'));
    expect(question.getByText(C.removeModule(2))).toBeTruthy();
    await userEvent.click(question.getByRole('button', { name: C.remove }));
    // There is always one to add to.
    expect(outline()).toEqual(['Untitled: ']);
  });
});

describe('the items of a module', () => {
  it('are added one after the other, without closing the dialog', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    type(/^Address/, 'https://learn.example.org/one');
    await press(C.add);
    expect(button(C.added)).toBeTruthy();
    const address = screen.getByRole('textbox', { name: /^Address/ });
    expect((address as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(address);
    type(/^Address/, 'https://learn.example.org/two');
    type(/^Title/, 'The second');
    await press(C.added);
    expect(outline()).toEqual(['Untitled: learn.example.org/one, The second']);
    await press(C.done);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('go in once on a double click, and nothing is said to be missing', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    type(/^Address/, 'https://learn.example.org/one');
    await userEvent.dblClick(button(C.add));
    expect(outline()).toEqual(['Untitled: learn.example.org/one']);
    expect(screen.queryByText(FIELD_ERRORS.url)).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /^Address/ }));
    // What is typed next is checked at once, also while the button still says "Added".
    type(/^Title/, 'No address');
    await press(C.added);
    expect(screen.getByText(FIELD_ERRORS.url)).toBeTruthy();
  });

  it('are asked for again once the button no longer says "Added"', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    type(/^Address/, 'https://learn.example.org/one');
    await press(C.add);
    await screen.findByRole('button', { name: C.add }, { timeout: 3000 });
    await press(C.add);
    expect(screen.getByText(FIELD_ERRORS.url)).toBeTruthy();
  });

  it('take an embed code, and keep only the address in it', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    await userEvent.click(screen.getByRole('radio', { name: C.video }));
    const code = '<iframe\nsrc="https://lessons.example.org/1?a=1&amp;b=2"\nonload="x()"></iframe>';
    await userEvent.click(screen.getByRole('textbox', { name: /^Address/ }));
    await userEvent.paste(code);
    const address = screen.getByRole<HTMLInputElement>('textbox', { name: /^Address/ });
    expect(address.value).toBe('https://lessons.example.org/1?a=1&b=2');
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('combobox', { name: 'What is it?' }).textContent).toContain('Video');
    await press(C.add);
    expect(latest[0]?.items[0]?.content).toEqual({
      kind: 'link',
      url: 'https://lessons.example.org/1?a=1&b=2',
      completionRule: 'on_confirm',
      activity: 'video',
      openIn: 'frame',
    });
    expect(document.querySelector('[data-item]')?.textContent).toContain('Video');
  });

  it('are done when the learner says so while they show inside the course page', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    type(/^Address/, 'https://lessons.example.org/1');
    await userEvent.click(screen.getByRole('radio', { name: F.onOpen }));
    await userEvent.click(screen.getByRole('switch'));
    expect(screen.queryByRole('radio', { name: F.onOpen })).toBeNull();
    const confirm = screen.getByRole('radio', { name: F.onConfirm });
    expect(confirm.getAttribute('aria-checked')).toBe('true');
    await press(C.add);
    expect(latest[0]?.items[0]?.content).toMatchObject({
      openIn: 'frame',
      completionRule: 'on_confirm',
    });
  });

  it('are done once opened again when they go back to a new tab', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    type(/^Address/, 'https://lessons.example.org/1');
    await userEvent.click(screen.getByRole('radio', { name: F.onOpen }));
    await userEvent.click(screen.getByRole('switch'));
    await userEvent.click(screen.getByRole('switch'));
    await press(C.add);
    expect(latest[0]?.items[0]?.content).toMatchObject({ completionRule: 'on_open' });
  });

  it('take a second embed code as what the first was asked for', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    await userEvent.click(screen.getByRole('radio', { name: C.video }));
    type(/^Address/, '<iframe src="https://lessons.example.org/1"></iframe>');
    await press(C.add);
    expect(screen.getByRole('radio', { name: C.video }).getAttribute('aria-checked')).toBe('true');
    type(/^Address/, '<iframe src="https://lessons.example.org/2"></iframe>');
    await press(C.added);
    expect(latest[0]?.items.map(({ content }) => content)).toMatchObject([
      { kind: 'link', url: 'https://lessons.example.org/1', activity: 'video', openIn: 'frame' },
      { kind: 'link', url: 'https://lessons.example.org/2', activity: 'video', openIn: 'frame' },
    ]);
  });

  it('are not added while something is wrong with them', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    type(/^Address/, 'learn.example.org');
    await press(C.add);
    expect(screen.getByText(FIELD_ERRORS.url)).toBeTruthy();
    expect(outline()).toEqual(['Untitled: ']);
  });

  it('are changed in the same dialog, which then closes', async () => {
    show();
    await fromMenu(C.itemActions('Why price comes up'), C.change);
    type(/^Title/, 'Price');
    await press(C.save);
    expect(outline()[0]).toBe('The basics: Price, Data safety');
    await waitFor(() => expect(document.activeElement).toBe(button(C.itemActions('Price'))));
  });

  it('keep their type once someone has opened them', async () => {
    const items = [anItem(1, 'Opened', { started: true })];
    show(draftOf({ modules: [{ id: moduleId(1), title: 'One', items }] }));
    await fromMenu(C.itemActions('Opened'), C.change);
    const video = screen.getByRole('radio', { name: C.video });
    expect(video.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText(C.kindFixed)).toBeTruthy();
  });

  it('move within their module and to another one', async () => {
    show();
    await fromMenu(C.itemActions('Data safety'), C.up);
    expect(outline()[0]).toBe('The basics: Data safety, Why price comes up');
    expect(document.activeElement).toBe(button(C.itemActions('Data safety')));
    await fromMenu(C.itemActions('Data safety'), C.elsewhere);
    await press(C.move);
    expect(outline()).toEqual(['The basics: Why price comes up', 'Practice: Data safety']);
    expect(said()).toBe('Data safety is now lesson 1 of 1 in Practice.');
  });

  it('go at once, but a package only after a question, as it cannot be put back', async () => {
    show();
    await fromMenu(C.itemActions('Why price comes up'), C.remove);
    expect(outline()[0]).toBe('The basics: Data safety');
    await fromMenu(C.itemActions('Data safety'), C.remove);
    expect(screen.getByText(C.removePackage(true))).toBeTruthy();
    expect(outline()[0]).toBe('The basics: Data safety');
  });

  it('say first that progress can go down, once people have opened them', async () => {
    show(opened(anItem(1, 'Opened', { started: true }), anItem(2, 'New')));
    await fromMenu(C.itemActions('Opened'), C.remove);
    expect(screen.getByRole('alertdialog').textContent).toContain(C.openedItem);
    expect(outline()).toEqual(['One: Opened, New']);
    await press(C.remove);
    expect(outline()).toEqual(['One: New']);
  });

  it('say both of a package that people have opened', async () => {
    show(opened(anItem(1, 'Game', { started: true, content: { kind: 'scorm' } })));
    await fromMenu(C.itemActions('Game'), C.remove);
    const question = screen.getByRole('alertdialog').textContent;
    expect(question).toContain(`${C.openedItem} ${C.removePackage(true)}`);
  });
});

describe('a module that is taken out', () => {
  const askFor = async (...items: SavedItem[]) => {
    show(opened(...items));
    await fromMenu(C.moduleActions(1, 'One'), C.remove);
    return screen.getByRole('alertdialog').textContent;
  };

  it('says that progress can go down when people have opened a lesson in it', async () => {
    const question = await askFor(anItem(1, 'New'), anItem(2, 'Opened', { started: true }));
    expect(question).toContain(`${C.removeModule(2)} ${C.openedModule}`);
  });

  it('says nothing of progress while nobody has', async () => {
    const question = await askFor(anItem(1, 'New'));
    expect(question).toContain(C.removeModule(1));
    expect(question).not.toContain('progress');
  });
});

describe('a link labelled Video', () => {
  const file = 'https://files.example.org/talk.mp4';
  const frame = () => screen.getByRole('switch', { name: LINK_COPY.frame });
  const label = async (name: string) => {
    await userEvent.click(screen.getByRole('combobox', { name: LINK_COPY.activity }));
    await userEvent.click(screen.getByRole('option', { name }));
  };

  it('is a video, not a web page, as soon as its address is there, until another is', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    const kind = () => screen.getByRole('combobox', { name: LINK_COPY.activity }).textContent;
    type(/^Address/, 'https://www.youtube.com/watch?v=abcDEF123_-');
    expect([kind(), frame().getAttribute('aria-checked')]).toEqual(['Video', 'true']);
    type(/^Address/, 'https://example.org/guide');
    expect([kind(), frame().getAttribute('aria-checked')]).toEqual(['Web page', 'false']);
    // What the author picks stays, whatever the address.
    await label('Assessment');
    type(/^Address/, 'https://youtu.be/abcDEF123_-');
    expect([kind(), frame().getAttribute('aria-checked')]).toEqual(['Assessment', 'false']);
    await label('Web page');
    expect([kind(), frame().getAttribute('aria-checked')]).toEqual(['Web page', 'false']);
  });

  it('opens inside the course when the address came first', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    type(/^Address/, file);
    expect(frame().getAttribute('aria-checked')).toBe('true');
    await press(C.add);
    expect(latest[0]?.items[0]?.content).toEqual({
      kind: 'link',
      url: file,
      activity: 'video',
      openIn: 'frame',
      completionRule: 'on_confirm',
    });
  });

  it('opens inside once given a YouTube address, unless the author turns it off', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    await label('Video');
    const url = 'https://www.youtube.com/watch?v=abcDEF123_-';
    type(/^Address/, url);
    expect(frame().getAttribute('aria-checked')).toBe('true');
    await userEvent.click(frame());
    type(/^Address/, `${url}&t=90`);
    await press(C.add);
    expect(latest[0]?.items[0]?.content).toEqual({
      kind: 'link',
      url: `${url}&t=90`,
      activity: 'video',
      completionRule: 'on_confirm',
    });
    // That choice was for the lesson just added.
    await label('Video');
    type(/^Address/, file);
    expect(frame().getAttribute('aria-checked')).toBe('true');
  });

  it('needs an address that plays in a frame and goes back to a tab for another activity', async () => {
    show(FIRST_DRAFT);
    await openNew('Untitled');
    await label('Video');
    for (const url of [
      '',
      'https://',
      'https://videos.example.org/watch/12',
      'http://files.example.org/talk.mp4',
      `https://${window.location.hostname}/talk.mp4`,
    ]) {
      type(/^Address/, url);
      expect(frame().getAttribute('aria-checked')).toBe('false');
    }
    type(/^Address/, file);
    expect(frame().getAttribute('aria-checked')).toBe('true');
    await label('Assessment');
    expect(frame().getAttribute('aria-checked')).toBe('false');
  });

  it('keeps an existing lesson in a new tab when edited', async () => {
    const content = {
      kind: 'link',
      url: file,
      activity: 'video',
      completionRule: 'on_open',
    } as const;
    const items = [anItem(1, 'Talk', { content })];
    show(draftOf({ modules: [{ id: moduleId(1), title: 'One', items }] }));
    await fromMenu(C.itemActions('Talk'), C.change);
    type(/^Title/, 'A talk');
    expect(frame().getAttribute('aria-checked')).toBe('false');
    await press(C.save);
    expect(latest[0]?.items[0]?.content).toEqual(content);
  });
});

describe('items from the library', () => {
  const sent = () => savedOf(latest, FIRST_DRAFT)[0]?.items;

  it('go in as they are, say so, and leave the dialog open for the next', async () => {
    show(FIRST_DRAFT);
    await press(C.addItemTo('Untitled'));
    await userEvent.click(await screen.findByRole('button', { name: 'Add Sales guide' }));
    const added = button('Added Sales guide');
    // The second press of a double click.
    await userEvent.click(added);
    expect(outline()).toEqual(['Untitled: Sales guide']);
    expect(screen.getByRole('dialog').textContent).toContain('Sales guide added to Untitled.');
    expect(screen.queryByRole('button', { name: C.add })).toBeNull();
    await userEvent.click(screen.getByRole('tab', { name: C.fromNew }));
    expect(button(C.add)).toBeTruthy();
    expect(sent()).toEqual([
      { title: 'Sales guide', description: 'Read this first.', libraryItemId: 'library-1' },
    ]);
    await press(C.done);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('are said to be in the module they went to, also when another is chosen after', async () => {
    show();
    await press(C.addItemTo('Practice'));
    await userEvent.click(await screen.findByRole('button', { name: 'Add Sales guide' }));
    await userEvent.click(screen.getByRole('combobox', { name: C.into }));
    await userEvent.click(screen.getByRole('option', { name: /The basics/ }));
    expect(screen.getByRole('dialog').textContent).toContain('Sales guide added to Practice.');
  });

  it('are still copied with another title, and not with another address', async () => {
    show(FIRST_DRAFT);
    await press(C.addItemTo('Untitled'));
    await userEvent.click(await screen.findByRole('button', { name: 'Add Sales guide' }));
    await press(C.done);
    await fromMenu(C.itemActions('Sales guide'), C.change);
    expect(screen.queryByRole('tab')).toBeNull();
    type(/^Title/, 'Our guide');
    await press(C.save);
    expect(sent()).toMatchObject([{ title: 'Our guide', libraryItemId: 'library-1' }]);

    await fromMenu(C.itemActions('Our guide'), C.change);
    type(/^Address/, 'https://example.org/other');
    await press(C.save);
    expect(sent()).toMatchObject([{ content: { url: 'https://example.org/other' } }]);
    expect(sent()?.[0]).not.toHaveProperty('libraryItemId');
  });
});

describe('packages', () => {
  it('are chosen in the same dialog, which says what is saved first', async () => {
    show(undefined, { packages: { ...packages, note: C.packageSaves } });
    await openNew('Practice');
    await userEvent.click(screen.getByRole('radio', { name: C.package }));
    expect(screen.queryByRole('textbox', { name: /^Address/ })).toBeNull();
    expect(screen.getByText(new RegExp(C.packageSaves))).toBeTruthy();
    expect(button(P.choose)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.add })).toBeNull();
  });

  it('are replaced from the menu, which says that the name and place stay', async () => {
    show();
    await fromMenu(C.itemActions('Data safety'), C.replace);
    expect(within(screen.getByRole('dialog')).getByText(P.itemLead('Data safety'))).toBeTruthy();
  });
});

describe('a course that is full, or being saved', () => {
  it('takes no more items in a full module, and says why', () => {
    const items = Array.from({ length: 100 }, (_, at) => anItem(at + 1, `Item ${at + 1}`));
    show(draftOf({ modules: [{ id: moduleId(1), title: 'Full', items }] }));
    expect(button(C.addItemTo('Full'))).toHaveProperty('disabled', true);
    expect(screen.getByText(LIMIT_COPY.module)).toBeTruthy();
  });

  it('cannot be changed while it is being saved', () => {
    show(undefined, { busy: true });
    expect(name(1)).toHaveProperty('disabled', true);
    expect(button(C.newModule)).toHaveProperty('disabled', true);
    expect(button(C.itemActions('Data safety'))).toHaveProperty('disabled', true);
  });
});
