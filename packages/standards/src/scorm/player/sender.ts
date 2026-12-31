import {
  canRetry,
  OFFLINE_AFTER,
  type PlayerEvent,
  reasonFor,
  type StopReason,
  waitAfter,
} from './answers.js';
import { bytesOf, CallQueue, type Chunk, type SetCall } from './queue.js';

export interface Answer {
  status: number;
  /** The error's code, when the server refused. */
  code?: string;
  applied?: number;
  finished?: boolean;
  /** The course counts as done, also while its content goes on. */
  completed?: boolean;
}

export interface SenderOptions {
  /** Which opening of the launch's page this is, as the server counts them. */
  page: number;
  /** Sends a commit. Rejects when the server cannot be reached. */
  post: (body: string, options: { leaving: boolean }) => Promise<Answer>;
  notify: (event: PlayerEvent) => void;
  wait: (milliseconds: number) => Promise<void>;
}

// The server takes 1 MB. A page that is going away may have about 64 KiB on its way at a time.
const MAX_BYTES = 900_000;
const MAX_LEAVING_BYTES = 60_000;
/**
 * Gets the content's calls to the server, in order and at least once: the server counts them,
 * so one that comes twice is applied once. Content is never kept waiting.
 */
export class Sender {
  private readonly queue = new CallQueue();
  private sending = false;
  private leaving = false;
  private finishing = false;
  private finished = false;
  private toldCompleted = false;
  private failures = 0;
  /** Failures since the last save or recovered connection, which is what the wait grows with. */
  private tries = 0;
  /** The connection came back, and no request has shown yet whether the server is in reach. */
  private reconnected = false;
  private retry?: { resume: () => void; onReconnect: boolean };
  /** The page knows that work waits. It holds until all that was committed is saved. */
  private toldWaiting = false;
  private leavingBytes = 0;
  private stopped: StopReason | undefined;

  constructor(private readonly options: SenderOptions) {}

  add(call: SetCall): void {
    this.queue.add(call);
  }

  /** The content committed or finished. Throws once nothing can be saved, so it is told. */
  commit(finish: boolean): void {
    if (this.stopped !== undefined) {
      throw new Error(`this player stopped: ${this.stopped}`);
    }
    this.queue.commit();
    this.finishing ||= finish;
    if (this.leaving) {
      this.sendLeaving();
    } else {
      void this.flush();
    }
  }

  /**
   * The content keeps more than the server takes, so its commit was refused. What it committed
   * before is still sent, and the rest once a commit fits again.
   */
  hold(): void {
    this.queue.hold();
    this.options.notify({ event: 'stopped', reason: 'too_large' });
  }

  /** Sends what is waiting, one request at a time, until nothing is. */
  async flush(): Promise<void> {
    if (this.sending) {
      return;
    }
    this.sending = true;
    while (this.hasWork()) {
      await this.sendNext();
    }
    this.sending = false;
  }

  /** The page may be about to go. What is waiting is sent now, whatever is on its way already. */
  leave(gone: boolean): void {
    // A page that goes is told so first and that it is hidden after: the second must not undo it.
    this.leaving ||= gone;
    this.sendLeaving();
  }

  /** The page came back after all. */
  comeBack(): void {
    this.leaving = false;
    void this.flush();
  }

  /**
   * A recovered connection ends a transport wait. The network can work a moment later than the
   * browser says, so the waits are short again after it. HTTP failures keep their delay.
   */
  online(): void {
    if (this.hasWork() && this.retry?.onReconnect !== false) {
      this.reconnected = true;
      this.retry?.resume();
    }
  }

  private hasWork(): boolean {
    const waiting = this.queue.size > 0 || this.finishing;
    return waiting && !this.finished && this.stopped === undefined;
  }

  private bodyOf({ last, ...chunk }: Chunk): string {
    const { page } = this.options;
    return JSON.stringify({ page, ...chunk, end: this.finishing && last ? 'finish' : 'commit' });
  }

  private async sendNext(): Promise<void> {
    const chunk = this.queue.next(MAX_BYTES);
    const answer = await this.options
      .post(this.bodyOf(chunk), { leaving: false })
      .catch(() => null);
    if (answer !== null && !canRetry(answer.status)) {
      this.take(answer, chunk);
      return;
    }
    // A page that was hidden meanwhile may have had all of it saved by a later request.
    if (this.hasWork()) {
      await this.failed(answer === null);
    }
  }

  private async failed(onReconnect: boolean): Promise<void> {
    this.failures += 1;
    this.tries = this.reconnected && onReconnect ? 1 : this.tries + 1;
    this.reconnected = false;
    if (!this.toldWaiting) {
      this.toldWaiting = true;
      this.options.notify({ event: 'waiting' });
    }
    if (this.failures === OFFLINE_AFTER) {
      this.options.notify({ event: 'stopped', reason: 'offline' });
    }
    // A hidden tab can save the queue while the regular sender is backing off.
    const wake = new Promise<void>((resume) => {
      this.retry = { resume, onReconnect };
    });
    await Promise.race([this.options.wait(waitAfter(this.tries)), wake]);
    this.retry = undefined;
  }

  private sendLeaving(): void {
    if (!this.hasWork()) {
      return;
    }
    const sure = this.queue.next(MAX_LEAVING_BYTES - this.leavingBytes);
    if (sure.last || sure.calls.length > 0) {
      this.sendOnce(sure, true);
    }
    // A browser may drop this one with the page, but it is the only way out for the rest.
    if (!sure.last) {
      this.sendOnce(this.queue.next(MAX_BYTES), false);
    }
  }

  private sendOnce(chunk: Chunk, leaving: boolean, body = this.bodyOf(chunk)): void {
    const bytes = leaving ? bytesOf(body) : 0;
    this.leavingBytes += bytes;
    this.options
      .post(body, { leaving })
      .then((answer) => {
        if (!canRetry(answer.status)) {
          this.take(answer, chunk);
        }
      })
      .catch(() => {
        // Refused by the browser rather than lost: other pages share the same allowance.
        if (leaving) {
          this.sendOnce(chunk, false, body);
        }
      })
      .finally(() => {
        this.leavingBytes -= bytes;
      });
  }

  private take({ status, code, applied, finished, completed }: Answer, chunk: Chunk): void {
    if (this.finished || this.stopped !== undefined) {
      return;
    }
    if (status !== 200 || applied === undefined) {
      this.refused(status, reasonFor(code), chunk);
      return;
    }
    const pending = this.queue.size;
    this.queue.confirm(applied);
    this.finished = finished === true;
    if (this.queue.size < pending || !this.hasWork()) {
      this.failures = 0;
      this.tries = 0;
      this.reconnected = false;
      this.retry?.resume();
    }
    this.tellSaved(completed === true);
  }

  private refused(status: number, reason: StopReason, chunk: Chunk): void {
    // The others are about the launch, so they hold whatever was answered meanwhile.
    if (reason === 'refused' && !this.queue.isCurrent(chunk)) {
      return;
    }
    if (status === 413 && this.queue.narrow()) {
      this.options.notify({ event: 'stopped', reason: 'too_large' });
      return;
    }
    const unsaved = this.hasWork() || this.queue.isHolding;
    this.stopped = reason;
    this.options.notify({ event: 'stopped', reason, ...(unsaved && { unsaved: true }) });
  }

  /** What was too much, and what still waits after a failure, are said apart. */
  private tellSaved(completed: boolean): void {
    const isNews = completed && !this.toldCompleted;
    this.toldCompleted ||= completed;
    this.toldWaiting &&= !this.finished && (this.finishing || this.queue.isBehind);
    this.options.notify({
      event: this.finished ? 'finished' : 'saved',
      ...(this.queue.isHolding && { unsaved: true }),
      ...(this.toldWaiting && { waiting: true }),
      ...(isNews && { completed: true }),
    });
  }
}
