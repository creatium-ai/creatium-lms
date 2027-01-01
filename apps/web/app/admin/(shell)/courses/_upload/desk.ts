import type { VideoUpload } from '@open-lms/contracts';
import { PUBLISHED_MEANWHILE, type UploadApi, type UploadProblem } from './api';
import { deskWith, isAt, progressOf, type DeskState, type Stage } from './desk-state';
import type { DeskTools } from './desk-tools';
import { hasEnded, throwAway, whatBecameOf, type RunEnd } from './ending';
import type { Progress } from './run';
import { forget, remember, uploadOf } from './same-file';
import { sendAlone } from './send-alone';
import { Store } from './store';
import { refusalText, UPLOAD_COPY as C } from './upload-copy';
import { whyNot } from './why-not';

export type { DeskState, DeskTools, Stage };

// The file and what was sent are fine: once the person is signed in again, it carries on.
const CAN_CARRY_ON = 'unauthenticated';

/** One page's uploads: the file being sent, and those left open earlier. React only draws it. */
export class UploadDesk extends Store<DeskState> {
  #run: AbortController | null = null;
  #ended: Promise<unknown> = Promise.resolve();
  #file: File | null = null;
  #wasPublished?: boolean;
  #left = false;

  constructor(
    private readonly tools: DeskTools,
    found: readonly VideoUpload[],
  ) {
    super(deskWith(found), (isWatched) => {
      this.#left = !isWatched;
      if (!isWatched) {
        // The page is gone: stop sending. What was sent stays on the LMS.
        this.#run?.abort();
      }
    });
  }

  draftShown(): void {
    if (this.state().live) {
      this.set({ live: false });
    }
  }

  #refuse(problem: string, canRetry = false): void {
    this.set({ stage: { kind: 'choosing' }, problem, canRetry });
  }

  #why({ code, limit }: UploadProblem): string {
    return this.tools.words?.[code] ?? refusalText(code, limit);
  }

  #drop(uploadId: string): void {
    forget(uploadId);
    this.set({ open: this.state().open.filter((upload) => upload.uploadId !== uploadId) });
  }

  /** Back to choosing, for one more. */
  readonly again = (): void => {
    this.set({ stage: { kind: 'choosing' }, problem: null, said: '' });
  };

  /** The API, which hears with each completion what the person knows of the course. */
  #api(): UploadApi {
    const { read, send, complete } = this.tools;
    return { read, send, complete: (uploadId) => complete(uploadId, this.#wasPublished) };
  }

  /**
   * A file was chosen: checks it, then carries on with its upload or starts one. `only`: the
   * upload that the person chose to go on with, for which no other file will do.
   */
  readonly choose = async (file: File, only?: VideoUpload): Promise<void> => {
    this.#file = file;
    // Kept while the file is sent: the page can read the course again, and nobody may look.
    this.#wasPublished = this.state().live || this.tools.isPublished?.();
    this.set({ stage: { kind: 'starting', fileName: file.name }, problem: null, said: '' });
    const wrong = await whyNot(file, only);
    if (wrong !== null) {
      this.#refuse(wrong);
      return;
    }
    const known = only ?? (this.tools.looksItself ? null : await uploadOf(file, this.state().open));
    if (known) {
      await remember(known.uploadId, file);
      await this.#carryOn(known, file);
      return;
    }
    await this.#start(file);
  };

  /** Once more with the file that was chosen last. */
  readonly retry = (): Promise<void> => (this.#file ? this.choose(this.#file) : Promise.resolve());

  async #start(file: File): Promise<void> {
    const body = { fileName: file.name.trim(), byteSize: file.size };
    const { open } = this.state();
    const started = await this.tools.start(body, file, open);
    if (!started) {
      this.again();
      return;
    }
    if (!started.ok) {
      const noOpenUpload = started.code === 'conflict' && !started.canRetry && open.length === 0;
      const conflict = this.tools.words?.startConflict ?? C.startConflict;
      this.#refuse(noOpenUpload ? conflict : this.#why(started), started.canRetry);
      return;
    }
    const { uploadId } = started.data;
    await remember(uploadId, file);
    if (this.tools.looksItself && open.some((upload) => upload.uploadId === uploadId)) {
      // Known from before, so it may have become a video meanwhile.
      await this.#carryOn(started.data, file);
      return;
    }
    this.set({ open: [...this.state().open, started.data] });
    await this.#send(started.data, file);
  }

  /** Asks what the LMS has by now: another tab or a lost answer may have changed it. */
  async #carryOn(upload: VideoUpload, file: File): Promise<void> {
    const now = await this.tools.read(upload.uploadId);
    if (now.ok) {
      await this.#send(now.data, file);
      return;
    }
    if (now.code === 'not_found') {
      this.#settle(upload, await whatBecameOf(this.#api(), upload.uploadId));
      return;
    }
    this.#refuse(this.#why(now));
  }

  async #send(upload: VideoUpload, file: File): Promise<void> {
    if (this.#left) {
      return;
    }
    const mine = new AbortController();
    this.#run = mine;
    const show = (progress: Progress, secondsLeft: number | null) =>
      this.set({ stage: { kind: 'sending', upload, progress, secondsLeft }, problem: null });
    show(progressOf(upload), null);
    // A paused run may still wait for an answer, and holds the lock that keeps other tabs out.
    await this.#ended;
    const running = sendAlone(this.tools, this.#api(), { upload, file, signal: mine.signal }, show);
    this.#ended = running.catch(() => null);
    const end = await running;
    if (!mine.signal.aborted) {
      this.#settle(upload, end);
    }
  }

  #settle(upload: VideoUpload, end: RunEnd | null): void {
    if (end === null) {
      this.#refuse(C.elsewhere);
      return;
    }
    if (end.kind === 'done') {
      this.#drop(upload.uploadId);
      this.set({ stage: { kind: 'done', course: end.course }, problem: null });
      return;
    }
    if (end.kind === 'stopped') {
      if (end.code === CAN_CARRY_ON && this.state().stage.kind === 'sending') {
        this.#pauseWith(this.#why(end));
        return;
      }
      if (end.code === PUBLISHED_MEANWHILE) {
        this.#wasPublished = true;
        this.set({ stage: { kind: 'asking', upload }, problem: null, live: true });
        return;
      }
      if (hasEnded(end)) {
        this.#drop(upload.uploadId);
      }
      this.#refuse(this.#why(end));
    }
  }

  /** It was to be thrown away, and became a video before that. Another file may be on its way. */
  #finishedFirst(upload: VideoUpload, end: RunEnd): void {
    const { stage } = this.state();
    if (stage.kind === 'choosing' || isAt(stage, upload.uploadId)) {
      this.#settle(upload, end);
    } else {
      this.#drop(upload.uploadId);
    }
  }

  #pauseWith(problem: string | null): void {
    const { stage } = this.state();
    if (stage.kind === 'sending') {
      this.set({ stage: { ...stage, kind: 'paused', secondsLeft: null }, problem });
    }
  }

  readonly pause = (): void => {
    this.#run?.abort();
    this.#pauseWith(null);
  };

  readonly resume = async (): Promise<void> => {
    const { stage } = this.state();
    if ((stage.kind === 'paused' || stage.kind === 'asking') && this.#file) {
      this.set({ stage: { kind: 'starting', fileName: stage.upload.fileName }, problem: null });
      await this.#carryOn(stage.upload, this.#file);
    }
  };

  /** Removes what was sent, and says whether it did. One that is a video by now is not touched. */
  readonly cancel = async (uploadId: string): Promise<boolean> => {
    const upload = this.state().open.find((one) => one.uploadId === uploadId);
    if (!upload) {
      return false;
    }
    const isMine = isAt(this.state().stage, uploadId);
    if (isMine) {
      this.pause();
    }
    const result = await throwAway(this.tools, uploadId);
    if (result === 'kept') {
      this.set({ problem: C.notCancelled, canRetry: false });
      return false;
    }
    if (result !== 'cancelled') {
      this.#finishedFirst(upload, result);
      return false;
    }
    this.#drop(uploadId);
    this.set({
      problem: null,
      said: C.cancelled,
      ...(isMine ? { stage: { kind: 'choosing' } } : {}),
    });
    return true;
  };
}
