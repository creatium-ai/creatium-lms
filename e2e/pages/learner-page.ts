import { type Locator, type Page, type Response } from '@playwright/test';

/** Page object for the learner's pages: My courses and one course, by role and name. */
export class LearnerPage {
  constructor(private readonly page: Page) {}

  open(path = '/courses'): Promise<Response | null> {
    return this.page.goto(path);
  }

  openCourse(courseId: string): Promise<Response | null> {
    return this.page.goto(`/courses/${courseId}`);
  }

  /** A finished course asks for its badges: they are here before the test goes on to another page. */
  async openFinishedCourse(courseId: string): Promise<void> {
    const badges = new RegExp(`/me/courses/${courseId}/badges`);
    await Promise.all([
      this.page.waitForEvent('requestfinished', (request) => badges.test(request.url())),
      this.openCourse(courseId),
    ]);
  }

  get main(): Locator {
    return this.page.getByRole('main');
  }

  heading(name: string): Locator {
    return this.main.getByRole('heading', { level: 1, name, exact: true });
  }

  message(name: string): Locator {
    return this.main.getByRole('heading', { name, exact: true });
  }

  get courseList(): Locator {
    return this.main.getByRole('list', { name: 'My courses' });
  }

  /** Every course on screen, the active one first. */
  get rows(): Locator {
    return this.main.locator('[data-course]');
  }

  get activeCourse(): Locator {
    return this.main.locator('[data-course][aria-current="true"]');
  }

  /** Only the completed courses. Each theme has its own word for them. */
  showFinished(): Promise<void> {
    return this.main.getByRole('button', { name: /^(Done|Completed|Finished)$/ }).click();
  }

  row(title: string): Locator {
    return this.rows.filter({ hasText: title });
  }

  /** The link of the course with this title; "Toolbox talk 2" is not "Toolbox talk 20". */
  courseLink(title: string): Locator {
    return this.courseList.getByRole('link', { name: new RegExp(`^${title}(?!\\d)`) });
  }

  /** All of the line or card a link opens from: the link lies over the whole of it. */
  lineOf(link: Locator): Locator {
    return this.main.getByRole('listitem').filter({ has: link });
  }

  /** True when focus is on the message with this heading, or inside it. */
  focusIsOn(heading: string): Promise<boolean> {
    return this.page.evaluate(
      (name) =>
        [...document.querySelectorAll('h1, h2, h3')].some(
          (found) => found.textContent === name && document.activeElement?.contains(found),
        ),
      heading,
    );
  }

  button(name: string | RegExp): Locator {
    return this.main.getByRole('button', { name });
  }

  link(name: string | RegExp): Locator {
    return this.main.getByRole('link', { name });
  }

  get backToCourses(): Locator {
    return this.main.getByRole('link', { name: 'Back to My courses' });
  }

  get progressBar(): Locator {
    return this.main.getByRole('progressbar', { name: 'Your progress' });
  }

  /** The player. The picture on the cover is drawn by a video of its own, which never plays. */
  get video(): Locator {
    return this.main.locator('video[controls]');
  }

  get still(): Locator {
    return this.main.locator('video[data-still]');
  }

  get completed(): Locator {
    return this.main.getByRole('status').filter({ hasText: 'Course completed' });
  }

  /** Seconds the video has played to, as the browser's player says. */
  position(): Promise<number> {
    return this.video.evaluate((video: HTMLVideoElement) => video.currentTime);
  }

  /** Where the browser's player loads the video from now. */
  address(): Promise<string | null> {
    return this.video.getAttribute('src');
  }

  /** Moves the browser's player, as dragging its time bar would. */
  seekTo(seconds: number): Promise<void> {
    return this.video.evaluate((video: HTMLVideoElement, to) => {
      video.currentTime = to;
    }, seconds);
  }

  /** Plays at this speed from now on. Says where the video was when the page was told so. */
  setSpeed(rate: number): Promise<number> {
    return this.video.evaluate(
      (video: HTMLVideoElement, to) =>
        new Promise<number>((done) => {
          video.addEventListener('ratechange', () => done(video.currentTime), { once: true });
          video.playbackRate = to;
        }),
      rate,
    );
  }

  pause(): Promise<void> {
    return this.video.evaluate((video: HTMLVideoElement) => video.pause());
  }

  play(): Promise<void> {
    return this.video.evaluate((video: HTMLVideoElement) => video.play());
  }

  isPaused(): Promise<boolean> {
    return this.video.evaluate((video: HTMLVideoElement) => video.paused);
  }
}
