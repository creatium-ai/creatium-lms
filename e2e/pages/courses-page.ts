import { expect, type Locator, type Page } from '@playwright/test';
import { AdminShellPage } from './admin-shell-page';

export const COURSES_PATH = '/admin/courses';
/** The courses that open one thing of their own, kept behind the library. */
export const OWN_PATH = `${COURSES_PATH}/library/own`;
export const REPORT_PATH = '/admin/analytics';
// Must match KEPT_COURSE_KEY in apps/web/app/admin/(shell)/courses/_new/kept-course.ts.
export const KEPT_COURSE_KEY = 'open-lms.new-course.v3';

/** The kinds of lesson that can be added, and the library, as their tiles name them. */
export type LessonKind =
  | 'Page'
  | 'Video'
  | 'File'
  | 'Web page'
  | 'SCORM, cmi5 or H5P'
  | 'Coach'
  | 'Roleplay'
  | 'Assessment'
  | 'Simulation'
  | 'Classroom session'
  | 'Questions'
  | 'Collection'
  | 'Poll'
  | 'Assignment'
  | 'Outside tool'
  | 'From the library'
  | 'From another course';

/** Page object for the admin course screens: the list, one course, the form and the report. */
export class CoursesPage {
  private readonly shell: AdminShellPage;

  constructor(private readonly page: Page) {
    this.shell = new AdminShellPage(page);
  }

  /** Opens an address and waits until the page reacts to input. */
  open(path = COURSES_PATH): Promise<void> {
    return this.shell.openShell(path);
  }

  openCourse(id: string): Promise<void> {
    return this.open(`${COURSES_PATH}/${id}`);
  }

  /**
   * Opens a part of a course's own page, which starts at what the course is made of. The page starts
   * to react a moment after the shell around it, and a press before that does nothing.
   */
  async openTab(name: 'Course' | 'People' | 'Details'): Promise<void> {
    const tab = this.main.getByRole('tab', { name: new RegExp(`^${name}`) });
    await expect(async () => {
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 500 });
    }).toPass();
  }

  get more(): Locator {
    return this.button(/^More: /);
  }

  get messages(): Locator {
    return this.main.locator('[data-course-messages]');
  }

  get editDetails(): Locator {
    return this.details.getByRole('link', { name: 'Edit details', exact: true });
  }

  async editCourseDetails(): Promise<void> {
    await expect(this.editDetails).toHaveText('Edit');
    await this.editDetails.click();
  }

  courseAction(name: string): Locator {
    return this.page
      .getByRole('menu', { name: /^More: / })
      .getByRole('menuitem', { name, exact: true });
  }

  async openMore(): Promise<void> {
    await expect(async () => {
      if ((await this.more.getAttribute('aria-expanded')) === 'false') {
        await this.more.click();
      }
      await expect(this.page.getByRole('menu', { name: /^More: / })).toBeVisible({ timeout: 500 });
    }).toPass();
  }

  async chooseCourseAction(name: string): Promise<void> {
    await this.openMore();
    await this.courseAction(name).click();
  }

  /** Drops the unfinished course this tab keeps, so the next one starts from an empty form. */
  private async forgetKeptCourse(): Promise<void> {
    await this.page.evaluate((key) => {
      try {
        window.sessionStorage.removeItem(key);
      } catch {
        // A tab with no page open yet has no storage, and keeps nothing.
      }
    }, KEPT_COURSE_KEY);
  }

  /** Names a new course, from an empty form, and goes on to its content. */
  async startCourse(name: string): Promise<void> {
    await this.forgetKeptCourse();
    await this.open(`${COURSES_PATH}/new`);
    await this.field('Course name').fill(name);
    await this.button('Next: add content').click();
  }

  /** Goes back on to the content, and presses its heading so `toPreview` is no double tap. */
  async toContent(name: string): Promise<void> {
    await this.button('Next: add content').click();
    await this.heading(name).click();
  }

  /**
   * Goes to the last step and touches the page there. A press on that step's buttons within a
   * moment of the last one counts as a double tap and does nothing, unless one elsewhere is between.
   */
  async toPreview(name: string): Promise<void> {
    await this.button('Next: review').click();
    await this.details.getByText(name, { exact: true }).click();
  }

  /** Asks for a lesson of a module. A new course with nothing in it has only the library's button. */
  addItemTo(module = 'Module 1'): Locator {
    return this.button(`Add lesson to ${module}`).or(this.button('Pick from library'));
  }

  /** What is asked first of a new lesson: a tile with the name of each kind. */
  tile(kind: LessonKind): Locator {
    return this.dialog.getByRole('button', { name: new RegExp(`^${kind}`) });
  }

  /** An item in the library of that dialog. */
  libraryItem(title: string): Locator {
    return this.dialog
      .getByRole('list', { name: 'Library items' })
      .getByRole('button')
      .filter({ has: this.page.getByText(title, { exact: true }) });
  }

  /** Opens the dialog for a new lesson of a module, where it asks what is added. */
  async askForItem(module = 'Module 1'): Promise<void> {
    await this.addItemTo(module).click();
    await expect(this.dialog).toBeVisible();
    // The library's button of an empty course is one step further.
    if ((await this.tile('Video').count()) === 0) {
      await this.dialogButton('Back').click();
    }
  }

  /** Opens the dialog for a new lesson of a module, at the fields of its kind. */
  async startItem(module = 'Module 1', kind: LessonKind = 'Web page'): Promise<void> {
    await this.askForItem(module);
    await this.tile(kind).click();
  }

  /**
   * Publishes a saved draft from its own page: by way of the last step, as nothing else publishes.
   * It touches the page there first, for the reason `toPreview` gives.
   */
  async publishDraft(): Promise<void> {
    await this.button('Next: review').click();
    await this.heading('Review and publish').waitFor();
    await this.main.getByRole('heading', { name: 'Curriculum' }).click();
    await this.button(/^Publish/).click();
  }

  /** Adds a page to a module, the first of a new course unless told otherwise. */
  async addPage(address: string, module = 'Module 1', title = ''): Promise<void> {
    await this.startItem(module);
    await this.dialogField('Link').fill(address);
    await this.dialogField('Name').fill(title);
    await this.dialogButton('Add web page').click();
    await this.dialogButton('Done').click();
  }

  get main(): Locator {
    return this.page.getByRole('main');
  }

  /** The card with a course's facts: beside its last step, and on its own page under Details. */
  get details(): Locator {
    return this.main.getByRole('group', { name: 'Course details' });
  }

  /** The picture of a course, and those it can be given once `openCovers` was called. */
  get covers(): Locator {
    return this.main.getByRole('group', { name: 'Cover picture' });
  }

  /** The page starts to react a moment after the shell around it: see `openTab`. */
  async openCovers(): Promise<void> {
    const button = this.button('Change cover picture');
    await expect(async () => {
      if ((await button.getAttribute('aria-expanded')) === 'false') {
        await button.click();
      }
      await expect(this.covers.getByRole('radio').first()).toBeVisible({ timeout: 500 });
    }).toPass();
  }

  /** The address of the first picture in a part of the page, once it is drawn. */
  async pictureIn(part: Locator): Promise<string> {
    const picture = part.locator('img').first();
    await expect
      .poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);
    return (await picture.getAttribute('src')) ?? '';
  }

  /** Uploads a PNG as the picture of the course, once its pictures are open. */
  async uploadCover(buffer: Buffer): Promise<void> {
    const chooser = this.page.waitForEvent('filechooser');
    await this.button('Upload your own picture').click();
    await (await chooser).setFiles({ name: 'cover.png', mimeType: 'image/png', buffer });
  }

  heading(name: string): Locator {
    return this.main.getByRole('heading', { level: 1, name, exact: true });
  }

  get search(): Locator {
    return this.main.getByRole('searchbox', { name: 'Search courses by title' });
  }

  filter(name: 'Status' | 'Type'): Locator {
    return this.main.getByRole('combobox', { name });
  }

  option(name: string): Locator {
    return this.page.getByRole('option', { name, exact: true });
  }

  get cards(): Locator {
    return this.main.getByRole('list', { name: 'Courses' }).getByRole('link');
  }

  /** The foot of the list: which courses these are, how many go on a page, and the other pages. */
  get pages(): Locator {
    return this.main.getByRole('navigation', { name: 'Pages of courses' });
  }

  async chooseSize(size: string): Promise<void> {
    await this.pages.getByRole('combobox', { name: 'Rows per page' }).click();
    await this.option(size).click();
  }

  /** The first courses of one category, under its name. */
  section(name: string): Locator {
    return this.main.getByRole('region', { name, exact: true });
  }

  course(name: string): Locator {
    return this.main.getByRole('link', { name });
  }

  button(name: string | RegExp): Locator {
    return this.main.getByRole('button', { name, exact: true });
  }

  link(name: string | RegExp): Locator {
    return this.main.getByRole('link', { name, exact: true });
  }

  field(name: string): Locator {
    return this.main.getByRole('textbox', { name });
  }

  get dialog(): Locator {
    return this.page.getByRole('dialog');
  }

  /** The question asked before something is taken away. */
  confirm(name: string): Locator {
    return this.page.getByRole('alertdialog').getByRole('button', { name, exact: true });
  }

  /** The switch between cards and rows, on the page itself. */
  look(name: 'Cards' | 'List'): Locator {
    return this.main
      .getByRole('group', { name: 'Show courses as' })
      .getByRole('button', { name, exact: true });
  }

  dialogField(name: string): Locator {
    return this.dialog.getByRole('textbox', { name });
  }

  dialogButton(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true });
  }

  /** Who the course is assigned to. */
  get assigned(): Locator {
    return this.main.getByRole('region', { name: 'Assigned to' });
  }

  /**
   * In the assign popup: a group or team by its name. `search` is a part of the name, for one that
   * is longer than a search may be.
   */
  async chooseAudience(name: string, search = name): Promise<void> {
    await this.dialog.getByRole('button', { name: /^Group or team/ }).click();
    await this.page.getByRole('combobox', { name: 'Search groups and teams' }).fill(search);
    // The list first opens unfiltered and still moves, so a click then can miss.
    await expect(this.page.getByRole('option').first()).toContainText(name);
    await this.page
      .getByRole('option', { name: new RegExp(`^${name} (Group|Division|Team)`) })
      .click();
  }

  person(name: string): Locator {
    return this.dialog.getByRole('checkbox', { name });
  }

  /** The learners: a table on a wide screen, a list on a phone. Only one is drawn. */
  get learners(): Locator {
    return this.main
      .getByRole('table', { name: 'Learners of this course' })
      .or(this.main.getByRole('list', { name: 'Learners of this course' }));
  }

  /** Where they are listed, also when nobody is left. It has the focus once a row has gone. */
  get learnerList(): Locator {
    return this.main.getByRole('group', { name: 'Learners of this course' });
  }

  /** Everyone in that list. Each opens what else there is to say of them. */
  get learnerNames(): Locator {
    return this.learners.getByRole('button');
  }

  /** The menu that says whom the list shows. */
  get learnerFilter(): Locator {
    return this.main.getByRole('button', { name: /^Show: / });
  }

  async showLearners(which: string): Promise<void> {
    await this.learnerFilter.click();
    await this.page.getByRole('menuitemradio', { name: which, exact: true }).click();
    await expect(this.learnerFilter).toHaveAccessibleName(`Show: ${which}`);
  }

  /** The search that narrows the list to one team or group. */
  get amongFilter(): Locator {
    return this.main.getByRole('button', { name: /^Team( or group)?: / });
  }

  get amongSearch(): Locator {
    return this.page.getByRole('combobox', { name: /^Search teams/ });
  }

  /** The card around the words that say why a list is empty. */
  get emptyCard(): Locator {
    return this.main.locator('[data-empty-state]').locator('xpath=..');
  }

  get amongChoices(): Locator {
    return this.page.getByRole('option');
  }

  /** `words` are the button's once it is chosen. */
  async showPeopleOf(name: string, words = name): Promise<void> {
    await this.amongFilter.click();
    if (name !== 'Everyone') {
      await this.amongSearch.fill(name);
    }
    await this.amongChoices
      .filter({ hasText: new RegExp(`^${name}`) })
      .first()
      .click();
    await expect(this.amongFilter).toHaveAccessibleName(`Team or group: ${words}`);
  }

  /** Opens one learner, and gives the dialog about them. */
  async openLearner(name: string): Promise<Locator> {
    await this.learnerNames.filter({ hasText: name }).click();
    const about = this.page.getByRole('dialog', { name, exact: true });
    await expect(about).toBeVisible();
    return about;
  }
}
