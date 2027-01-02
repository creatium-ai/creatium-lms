import type { AttemptProgress } from '@open-lms/contracts';
import { isTransient, type ClientFailure, type ClientResult } from '../_client/learner-api';
import { clamp, figuresOf, furtherAlong, retrySeconds, same } from './report-figures';
import type { ReportFigures } from './report-figures';
import type { ReporterWorld, Stopped } from './session-types';

export type { ReporterView, Stopped } from './session-types';

/**
 * Tells the server how far a video has played, and keeps what the server answered. The player
 * shows only that answer. Every report carries the whole play time so far, so one that is lost,
 * late or sent twice changes nothing: the next one says it all again.
 */

export interface Reporter {
  /** A server read can confirm completion before the report itself answers. */
  confirm(attempt: AttemptProgress): void;
  /** The video started playing, or the tab came back: make sure the next report is planned. */
  wake(): void;
  /** Report now: the video paused or ended. */
  now(): void;
  /** Report at once, even beside one in flight: the tab is hidden or the page is going away. */
  leaving(): void;
  /** The connection is back: do not wait out the retry delay. */
  online(): void;
  /** After signing in again: send the same attempt's figures once more. */
  resume(): void;
  stop(): void;
}

export const UNAUTHENTICATED = 'unauthenticated';
const MILLISECONDS = 1000;
// Below this the server and the player agree.
const EPSILON = 0.05;
// Answers in a row that credit nothing before a paused player stops asking.
const MAX_STALLED = 2;

const mayPass = (failure: ClientFailure): boolean =>
  isTransient(failure) || failure.code === UNAUTHENTICATED;

class ProgressReporter implements Reporter {
  private server: AttemptProgress;
  private stopped: Stopped | null = null;
  private lastSent: ReportFigures | null = null;
  private cancel: (() => void) | null = null;
  private inFlight = 0;
  private failures = 0;
  private stalled = 0;
  private again = false;
  private dead = false;
  private toldWaiting = false;

  constructor(
    attempt: AttemptProgress,
    private readonly everySeconds: number,
    private readonly world: ReporterWorld,
  ) {
    this.server = attempt;
  }

  confirm(attempt: AttemptProgress): void {
    if (this.quiet() || !attempt.completedAt || attempt.attemptId !== this.server.attemptId) {
      return;
    }
    this.clearTimer();
    this.server = attempt;
    this.failures = 0;
    this.show();
  }

  wake(): void {
    this.stalled = 0;
    if (this.cancel === null && this.inFlight === 0) {
      this.plan();
    }
  }

  now(): void {
    // While a retry is waiting, it will carry these figures.
    if (this.failures === 0 || this.cancel === null) {
      this.report(false);
    }
  }

  leaving(): void {
    this.report(true);
  }

  online(): void {
    if (this.failures > 0 && this.inFlight === 0) {
      this.report(false);
    }
  }

  resume(): void {
    if (this.stopped?.code === UNAUTHENTICATED) {
      this.stopped = null;
      // The message to sign in stays until the server has answered.
      this.toldWaiting = true;
      this.report(false);
    }
  }

  stop(): void {
    this.dead = true;
    this.clearTimer();
  }

  private quiet(): boolean {
    return this.dead || this.stopped !== null || this.server.completedAt !== null;
  }

  private clearTimer(): void {
    this.cancel?.();
    this.cancel = null;
  }

  private after(seconds: number): void {
    this.clearTimer();
    this.cancel = this.world.later(() => {
      this.cancel = null;
      this.report(false);
    }, seconds * MILLISECONDS);
  }

  private report(urgent: boolean): void {
    if (this.quiet()) {
      return;
    }
    const body = figuresOf(this.world.reading());
    // Saying the same again adds nothing; one in flight is followed up once it is answered.
    const repeat = same(body, this.lastSent);
    if (urgent ? repeat : this.inFlight > 0) {
      this.again = this.again || !(urgent || repeat);
      return;
    }
    this.clearTimer();
    this.lastSent = body;
    this.inFlight += 1;
    if (!this.toldWaiting) {
      this.show();
    }
    void this.world.send(body).then((result) => this.settle(result, body));
  }

  private settle(result: ClientResult<AttemptProgress>, body: ReportFigures): void {
    this.inFlight -= 1;
    if (this.quiet()) {
      return;
    }
    if (result.ok) {
      this.saved(result.data, body);
    } else if (body === this.lastSent || !mayPass(result.failure)) {
      this.failed(result.failure);
      return;
    }
    // One that failed with a later one after it changes nothing: that one carries all of it.
    this.goOn();
    this.show();
  }

  private saved(answer: AttemptProgress, body: ReportFigures): void {
    const before = this.server.timeSpentSeconds;
    this.server = furtherAlong(this.server, answer);
    // An earlier report does not hold what a later one failed to bring.
    this.failures = body === this.lastSent || this.server.completedAt ? 0 : this.failures;
    this.stalled = this.server.timeSpentSeconds > before + EPSILON ? 0 : this.stalled + 1;
    this.world.adopt(this.server.timeSpentSeconds);
  }

  private goOn(): void {
    if (this.quiet()) {
      this.clearTimer();
      return;
    }
    if (this.inFlight > 0) {
      // An older answer must leave the newest report's retry in place.
      return;
    }
    if (this.again) {
      this.again = false;
      this.report(false);
      return;
    }
    this.plan();
  }

  private failed(failure: ClientFailure): void {
    this.again = false;
    if (!isTransient(failure)) {
      this.clearTimer();
      const { code, requestId } = failure;
      this.stopped = { code, requestId, ...(this.failures > 0 && { unsaved: true }) };
      this.show();
      return;
    }
    // Retry the failed figures, but only once if hide and pagehide arrive together.
    this.lastSent = null;
    this.failures += 1;
    this.after(retrySeconds(this.failures, this.world.jitter()));
    this.show();
  }

  /** While playing: one beat from now. Paused: once the uncredited time has really passed. */
  private plan(): void {
    // A try that is planned already carries the rest.
    if (this.quiet() || (this.failures > 0 && this.cancel !== null)) {
      return;
    }
    this.clearTimer();
    const reading = this.world.reading();
    if (reading.playing) {
      this.after(this.everySeconds);
      return;
    }
    if (reading.visible && this.isBehind()) {
      this.after(Math.min(this.everySeconds, Math.max(1, this.uncredited())));
    }
  }

  private uncredited(): number {
    return clamp(this.world.reading().watchedSeconds) - this.server.timeSpentSeconds;
  }

  /** The server has not counted all that played, and may yet. */
  private isBehind(): boolean {
    return this.uncredited() > EPSILON && this.stalled < MAX_STALLED;
  }

  private show(): void {
    const { server, stopped } = this;
    const waiting = !this.quiet() && (this.inFlight > 0 || this.cancel !== null || this.isBehind());
    this.toldWaiting = waiting;
    this.world.show({ server, stopped, waiting, retrying: stopped === null && this.failures > 0 });
  }
}

export function createReporter(
  options: { attempt: AttemptProgress; everySeconds: number },
  world: ReporterWorld,
): Reporter {
  return new ProgressReporter(options.attempt, options.everySeconds, world);
}
