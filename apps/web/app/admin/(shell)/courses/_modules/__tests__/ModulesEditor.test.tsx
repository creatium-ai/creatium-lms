import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anItem, moduleId, theModules } from '../../../../../../test/modules';
import { renderInTheme } from '../../../../../../test/render';
import { LINK_COPY } from '../../_form/link-shown';
import type { LibraryPick } from '../../_library/pick/find-items';
import { PACKAGE_COPY as P } from '../../_package/package-copy';
import { keptText, signedUpText } from '../../_sessions/copy';
import { ADD_LABEL, TILE, TITLE } from '../_add/add-copy';
import { applyChange } from '../changes';
import { draftOf, FIRST_DRAFT, savedOf, type Draft } from '../draft';
import { EDITOR_COPY as C, LIMIT_COPY } from '../editor-copy';
import { ModulesEditor, type ModulesEditorProps } from '../ModulesEditor';
import type { PackageHost } from '../usePackageItem';

const library = vi.hoisted(() => ({ findItemsAction: vi.fn() }));
vi.mock('../../_library/pick/actions', () => library);
const sessions = vi.hoisted(() => ({ readSignedUp: vi.fn() }));
vi.mock('../../_sessions/actions', () => sessions);
vi.mock('../../_cover/defaults', () => ({
  DEFAULT_PICTURES: [{ name: 'desk-forest', src: '/one.webp', shows: 'One' }],
}));

const packages: PackageHost = {
  note: null,
  ready: vi.fn(),
  take: vi.fn(),
  read: vi.fn(),
  refresh: vi.fn(),
};
const GUIDE: LibraryPick = {
  id: 'library-1',
  title: 'Sales guide',
  description: 'Read this first.',
  content: { kind: 'link', url: 'https://example.org/guide', completionRule: 'on_confirm' },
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
/** The dialog for a new item, at what it is. */
const openNew = async (module: string, choice: keyof typeof TILE | 'library') => {
  await press(C.addItemTo(module));
  await press(new RegExp(`^${choice === 'library' ? TITLE.library : TILE[choice].name}`));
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

it('edits the optional mark and sends false when the author switches back', async () => {
  const start = draftOf(theModules());
  show(start);
  const toggle = async () => {
    await fromMenu(C.itemActions('Why price comes up'), C.change);
    await userEvent.click(screen.getByRole('switch', { name: 'Optional' }));
    await press(C.save);
  };
  await toggle();
  expect(screen.getByText('Optional')).toBeTruthy();
  expect(savedOf(latest, start)[0]?.items[0]?.optional).toBe(true);
  const marked = latest;
  await toggle();
  expect(savedOf(latest, marked)[0]?.items[0]?.optional).toBe(false);
});

describe('hiding', () => {
  const LESSON = 'Why price comes up';
  const quiet = () => document.querySelectorAll('[data-quiet]').length;
  const icons = () => [...document.querySelectorAll('li[data-item] svg')].map((it) => it.outerHTML);

  it('marks a lesson in its place, and shows it again', async () => {
    const start = draftOf(theModules());
    show(start);
    const [before, drawn] = [outline(), icons()];
    await fromMenu(C.itemActions(LESSON), C.hide);
    expect(said()).toBe(`${LESSON} is hidden from learners.`);
    expect(screen.getAllByText(C.hidden)).toHaveLength(1);
    expect(quiet()).toBe(1);
    expect([outline(), icons()]).toEqual([before, drawn]);
    expect(savedOf(latest, start)[0]?.items[0]?.hidden).toBe(true);
    expect(document.activeElement).toBe(button(C.itemActions(LESSON)));

    await fromMenu(C.itemActions(LESSON), C.show);
    expect(said()).toBe(`${LESSON} is shown to learners.`);
    expect(screen.queryByText(C.hidden)).toBeNull();
    expect(savedOf(latest, start)[0]?.items[0]?.hidden).toBeUndefined();
  });

  it('marks a module once, and every lesson in it is quieter', async () => {
    const start = draftOf(theModules());
    show(start);
    const menu = C.moduleActions(1, start[0]!.title);
    await fromMenu(menu, C.hide);
    expect(screen.getAllByText(C.hidden)).toHaveLength(1);
    expect(quiet()).toBe(1 + start[0]!.items.length);
    expect(savedOf(latest, start)[0]?.hidden).toBe(true);
    await fromMenu(menu, C.show);
    expect(quiet()).toBe(0);
  });
});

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
    expect(outline().at(-1)).toBe(': ');
    await waitFor(() => expect(document.activeElement).toBe(name(3)));
    await userEvent.keyboard('Next steps');
    expect(outline().at(-1)).toBe('Next steps: ');
  });

  it('take the first name typed', async () => {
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

  it.each([' ', 'Untitled'])('have no name when %j is typed, and the field says so', (typed) => {
    show();
    fireEvent.change(name(1), { target: { value: typed } });
    fireEvent.blur(name(1));
    expect((name(1) as HTMLInputElement).value).toBe('');
    expect((name(1) as HTMLInputElement).placeholder).toBe(C.noName);
  });

  it('are not changed by a look at an empty name', () => {
    const apply = vi.fn();
    show(FIRST_DRAFT, { apply });
    fireEvent.focus(name(1));
    fireEvent.blur(name(1));
    expect(apply).not.toHaveBeenCalled();
  });

  it('are called by their place where they have no name, once', async () => {
    const [basics, practice] = theModules().modules;
    show(draftOf({ modules: [basics!, { ...practice!, title: 'Untitled' }] }));
    expect((name(2) as HTMLInputElement).value).toBe('');
    expect(button('Actions for module 2')).toBeTruthy();
    await fromMenu(C.itemActions('Data safety'), C.elsewhere);
    expect(screen.getByRole('combobox', { name: C.into }).textContent).toBe('Module 2');
    await press(C.move);
    expect(said()).toBe('Data safety is now lesson 1 of 1 in Module 2.');
    expect(screen.getByRole('list', { name: 'Module 2' })).toBeTruthy();
    await fromMenu('Actions for module 2', C.remove);
    expect(screen.getByRole('alertdialog').textContent).toContain('Remove “Module 2”?');
  });

  it('say which one was moved or removed by the place it had', async () => {
    const [basics, practice] = theModules().modules;
    show(draftOf({ modules: [basics!, { ...practice!, title: 'Untitled' }] }));
    await fromMenu('Actions for module 2', C.up);
    expect(said()).toBe('Module 2 is now module 1 of 2.');
    await fromMenu('Actions for module 1', C.remove);
    expect(said()).toBe('Module 1 removed.');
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
    const [status] = screen.getAllByRole('status');
    if (!status) {
      throw new Error('Missing status');
    }
    const editor = screen.getByRole('region', { name: C.editor });
    await fromMenu(C.moduleActions(1, 'The basics'), C.remove);
    expect(editor.hasAttribute('inert')).toBe(true);
    expect(status.closest('[inert]')).toBeNull();
    const question = within(screen.getByRole('alertdialog'));
    expect(question.getByText(`${C.removeModule(2)} ${C.comeBack}`)).toBeTruthy();
    await userEvent.click(question.getByRole('button', { name: C.remove }));
    expect(editor.hasAttribute('inert')).toBe(false);
    expect(status.isConnected).toBe(true);
    // There is always one to add to.
    expect(outline()).toEqual([': ']);
  });
});

describe('the items of a module', () => {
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

  it('go at once, but a package only after a question, which says how it comes back', async () => {
    show();
    await fromMenu(C.itemActions('Why price comes up'), C.remove);
    expect(outline()[0]).toBe('The basics: Data safety');
    await fromMenu(C.itemActions('Data safety'), C.remove);
    expect(screen.getByText(C.comesBack)).toBeTruthy();
    expect(outline()[0]).toBe('The basics: Data safety');
  });

  it('lets an unsaved library package go at once', async () => {
    const [module] = opened(anItem(1, 'Game', { content: { kind: 'scorm' } }));
    show(
      module
        ? [
            {
              ...module,
              items: module.items.map((item) => ({ ...item, id: null, libraryItemId: item.key })),
            },
          ]
        : [],
    );
    await fromMenu(C.itemActions('Game'), C.remove);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(outline()).toEqual(['One: ']);
  });

  it('warns before removing an unsaved package that would need another upload', async () => {
    const [module] = opened(anItem(1, 'Game', { content: { kind: 'scorm' } }));
    show(module ? [{ ...module, items: module.items.map((item) => ({ ...item, id: null })) }] : []);
    await fromMenu(C.itemActions('Game'), C.remove);
    const question = screen.getByRole('alertdialog').textContent;
    expect(question).toContain('upload');
    expect(question).not.toContain(C.comesBack);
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
    expect(question).toContain(`${C.openedItem} ${C.comesBack}`);
  });
});

const COURSE = 'course-1';
const session = (place: number, title: string, changes: Partial<SavedItem> = {}) =>
  anItem(place, title, { content: { kind: 'session' }, ...changes });

describe('a classroom session that is hidden', () => {
  const isHidden = () => latest[0]?.hidden ?? latest[0]?.items[0]?.hidden ?? false;

  it('asks first, and says how many people keep their place', async () => {
    const item = session(1, 'Practice day');
    sessions.readSignedUp.mockResolvedValue({ [item.id]: 2, other: 5 });
    show(opened(item), { courseId: COURSE });
    await fromMenu(C.itemActions('Practice day'), C.hide);
    expect(await screen.findByText(keptText(2))).toBeTruthy();
    expect(isHidden()).toBe(false);
    await press(C.hide);
    expect(isHidden()).toBe(true);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await fromMenu(C.itemActions('Practice day'), C.show);
    expect(isHidden()).toBe(false);
  });

  it('asks for a module too, without the sessions that were out of sight already', async () => {
    const items = [session(1, 'Practice day'), session(2, 'Review day', { hidden: true })];
    sessions.readSignedUp.mockResolvedValue(
      Object.fromEntries(items.map(({ id }, place) => [id, place + 1])),
    );
    show(opened(...items), { courseId: COURSE });
    await fromMenu(C.moduleActions(1, 'One'), C.hide);
    expect(await screen.findByText(keptText(1))).toBeTruthy();
    await press(C.hide);
    expect(isHidden()).toBe(true);
  });

  it('hides it without a question when nobody is signed up', async () => {
    sessions.readSignedUp.mockResolvedValue({});
    show(opened(session(1, 'Practice day')), { courseId: COURSE });
    await fromMenu(C.itemActions('Practice day'), C.hide);
    await waitFor(() => expect(isHidden()).toBe(true));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(said()).toBe('Practice day is hidden from learners.');
  });

  it('says that places are kept when the number is not known', async () => {
    sessions.readSignedUp.mockResolvedValue(null);
    show(opened(session(1, 'Practice day')), { courseId: COURSE });
    await fromMenu(C.itemActions('Practice day'), C.hide);
    expect(await screen.findByText(keptText(null))).toBeTruthy();
  });
});

describe('a classroom session that is taken out', () => {
  it('asks first, and says how many people are signed up and told', async () => {
    const item = session(1, 'Practice day');
    sessions.readSignedUp.mockResolvedValue({ [item.id]: 3, other: 5 });
    show(opened(item), { courseId: COURSE });
    await fromMenu(C.itemActions('Practice day'), C.remove);
    expect(sessions.readSignedUp).toHaveBeenCalledWith(COURSE);
    expect(await screen.findByText(new RegExp(signedUpText(3)))).toBeTruthy();
    expect(outline()).toEqual(['One: Practice day']);
  });

  it('counts all of a module, and says that people are told when the number is not known', async () => {
    const items = [session(1, 'Practice day'), session(2, 'Review day')];
    sessions.readSignedUp.mockResolvedValue(
      Object.fromEntries(items.map(({ id }, place) => [id, place + 1])),
    );
    show(opened(...items), { courseId: COURSE });
    await fromMenu(C.moduleActions(1, 'One'), C.remove);
    expect(await screen.findByText(new RegExp(signedUpText(3)))).toBeTruthy();
    cleanup();
    sessions.readSignedUp.mockResolvedValue(null);
    show(opened(...items), { courseId: COURSE });
    await fromMenu(C.moduleActions(1, 'One'), C.remove);
    expect(await screen.findByText(new RegExp(signedUpText(null)))).toBeTruthy();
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
    expect(question).toContain(`${C.removeModule(2)} ${C.openedModule} ${C.comeBack}`);
  });

  it('says nothing of progress while nobody has', async () => {
    const question = await askFor(anItem(1, 'New'));
    expect(question).toContain(C.removeModule(1));
    expect(question).not.toContain('progress');
  });
});

describe('a link labelled Video that is there', () => {
  const file = 'https://files.example.org/talk.mp4';
  const frame = () => screen.getByRole('switch', { name: LINK_COPY.frame });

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
  const choose = async (title: string) =>
    userEvent.click(await screen.findByRole('button', { name: `${title} Web page` }));
  const sent = () => savedOf(latest, FIRST_DRAFT)[0]?.items;

  it('go in as they are, say so, and leave the dialog open for the next', async () => {
    show(FIRST_DRAFT);
    await openNew('Module 1', 'library');
    await choose('Sales guide');
    await press('Add lesson');
    // The second press of a double click.
    await press(C.added);
    expect(outline()).toEqual([': Sales guide']);
    expect(screen.getByRole('dialog').textContent).toContain('Sales guide added to Module 1.');
    expect(sent()).toEqual([
      { title: 'Sales guide', description: 'Read this first.', libraryItemId: 'library-1' },
    ]);
    await press(C.done);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('go in several at a time, in the order they were chosen', async () => {
    const TIPS: LibraryPick = { ...GUIDE, id: 'library-2', title: 'Phone tips' };
    library.findItemsAction.mockResolvedValue({ kind: 'found', items: [GUIDE, TIPS], next: null });
    show(FIRST_DRAFT);
    await openNew('Module 1', 'library');
    // Nothing is chosen yet, so it goes to where that is done.
    await press('Add lesson');
    expect(document.activeElement?.textContent).toBe('Sales guide Web page');
    await choose('Phone tips');
    await choose('Sales guide');
    // Which two, as a search can hide them.
    expect(screen.getByRole('dialog').textContent).toContain('2 chosenPhone tips, Sales guide');
    await press('Add 2 lessons');
    expect(outline()).toEqual([': Phone tips, Sales guide']);
    expect(new Set(latest[0]?.items.map(({ key }) => key)).size).toBe(2);
    expect(screen.getByRole('dialog').textContent).toContain('2 lessons added.');
    expect(button('Phone tips Web page, added').getAttribute('aria-pressed')).toBe('false');
  });

  it('are said to be in the module they went to, also when another is chosen after', async () => {
    show();
    await openNew('Practice', 'library');
    await choose('Sales guide');
    await press('Add lesson');
    await userEvent.click(screen.getByRole('combobox', { name: C.into }));
    await userEvent.click(screen.getByRole('option', { name: /The basics/ }));
    expect(screen.getByRole('dialog').textContent).toContain('Sales guide added to Practice.');
  });

  it('are still copied with another title, and not with another address', async () => {
    show(FIRST_DRAFT);
    await openNew('Module 1', 'library');
    await choose('Sales guide');
    await press('Add lesson');
    await press(C.done);
    await fromMenu(C.itemActions('Sales guide'), C.change);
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
    await openNew('Practice', 'package');
    expect(screen.getByText(new RegExp(C.packageSaves))).toBeTruthy();
    expect(button(P.choose)).toBeTruthy();
    expect(screen.queryByRole('button', { name: ADD_LABEL.link })).toBeNull();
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

describe('a text between lessons', () => {
  const [guide, review] = [anItem(1, 'Guide'), anItem(2, 'Review')];
  const written = async (menu: string, entry: string, text: string) => {
    await fromMenu(menu, entry);
    type(/^Text/, text);
    await press(C.save);
  };
  const lines = () => screen.getAllByRole('listitem').map((row) => row.textContent);

  it('is written above a lesson and at the end of a module, and does not become a lesson', async () => {
    show(opened(guide, review));
    await written(C.itemActions('Review'), 'Add text above', ' Read on.\r\nThen talk. ');
    await written(C.moduleActions(1, 'One'), 'Add text at the end', 'Well done.');
    const [module] = latest;
    expect(module).toMatchObject({
      textBelow: 'Well done.',
      items: [{}, { textAbove: 'Read on.\nThen talk.' }],
    });
    expect(module?.items).toHaveLength(2);
    expect(lines().join('|')).toMatch(/Guide.*Read on\.\nThen talk\..*Review.*Well done\./s);
  });

  it('goes away when it is left empty', async () => {
    show(opened(guide, { ...review, textAbove: 'Read on.' }));
    await written(C.itemActions('Review'), 'Change the text above', '  ');
    expect(latest[0]?.items[1]?.textAbove).toBeNull();
    expect(screen.queryByText('Read on.')).toBeNull();
  });

  it('cannot be at the end of a module without lessons', async () => {
    show(opened());
    await press(C.moduleActions(1, 'One'));
    const entry = screen.getByRole('menuitem', { name: 'Add text at the end' });
    expect(entry.getAttribute('aria-disabled')).toBe('true');
  });

  it('can still be changed there once the lessons are gone', async () => {
    show(draftOf({ modules: [{ id: moduleId(1), title: 'One', textBelow: 'Bye.', items: [] }] }));
    await written(C.moduleActions(1, 'One'), 'Change the text at the end', '');
    expect(latest[0]?.textBelow).toBeNull();
  });
});
