import type { CreateVideoUploadBody, VideoUpload } from '@open-lms/contracts';
import { PUBLISHED_MEANWHILE, type Answer, type UploadApi } from './api';
import { progressOf, uploadAt, type DeskState, type Stage } from './desk-state';
import { cancelOrFind, hasEnded, whatBecameOf, type RunEnd } from './ending';
import { problemWith } from './look';
import { createPace } from './pace';
import { runUpload, type Progress, type RunOptions } from './run';
import { forget, remember, uploadOf } from './same-file';
import { fileProblemText, refusalText, UPLOAD_COPY as C } from './upload-copy';

export type { DeskState, Stage };

export interface DeskTools extends UploadApi {
  start: (body: CreateVideoUploadBody) => Promise<Answer<VideoUpload>>;
  cancel: (uploadId: string) => Promise<Answer<unknown>>;
  /** Runs the work, or answers null when another tab is sending the same upload. */
  alone: <T>(uploadId: string, work: () => Promise<T>) => Promise<T | null>;
  wait: RunOptions['wait'];
  /** Whether the page shows a published course right now. Left out where it does not know. */
  isPublished?: () => boolean;
  now: () => number;
}

// The file and what was sent are fine: once the person is signed in again, it carries on.
const CAN_CARRY_ON = 'unauthenticated';

/** One page's uploads: the file being sent, and those left open earlier. React only draws it. */
export class UploadDesk {
  #state: DeskState;
  #listeners = new Set<() => void>();
  #run: AbortController | null = null;
  #ended: Promise<unknown> = Promise.resolve();
  #file: File | null = null;
  #wasPublished?: boolean;
  #left = false;

  constructor(
    private readonly tools: DeskTools,
    found: readonly VideoUpload[],
  ) {
    this.#state = { stage: { kind: 'choosing' }, open: found, problem: null, said: '' };
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#left = false;
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) {
        // The page is gone: stop sending. What was sent stays on the LMS.
        this.#left = true;
        this.#run?.abort();
      }
    };
  };

  readonly state = (): DeskState => this.#state;

  draftShown(): void {
    if (this.#state.live) {
      this.#set({ live: false });
    }
  }

  #set(change: Partial<DeskState>): void {
    this.#state = { ...this.#state, ...change };
    this.#listeners.forEach((listener) => listener());
  }

  #refuse(problem: string): void {
    this.#set({ stage: { kind: 'choosing' }, problem });
  }

  #drop(uploadId: string): void {
    forget(uploadId);
    this.#set({ open: this.#state.open.filter((upload) => upload.uploadId !== uploadId) });
  }

  /** The API, which hears with each completion what the person knows of the course. */
  #api(): UploadApi {
    const { read, send, complete } = this.tools;
    return { read, send, complete: (uploadId) => complete(uploadId, this.#wasPublished) };
  }

  /** A file was chosen: checks it, then carries on with its upload or starts one. */
  readonly choose = async (file: File): Promise<void> => {
    // Kept while the file is sent: the page can read the course again, and nobody may look.
    this.#wasPublished = this.#state.live || this.tools.isPublished?.();
    this.#set({ stage: { kind: 'starting', fileName: file.name }, problem: null, said: '' });
    const wrong = await problemWith(file);
    if (wrong) {
      this.#refuse(fileProblemText(wrong));
      return;
    }
    const known = uploadOf(file, this.#state.open);
    if (known) {
      await this.#carryOn(known, file);
      return;
    }
    const started = await this.tools.start({ fileName: file.name.trim(), byteSize: file.size });
    if (!started.ok) {
      this.#refuse(refusalText(started.code, started.limit));
      return;
    }
    remember(started.data.uploadId, file);
    this.#set({ open: [...this.#state.open, started.data] });
    await this.#send(started.data, file);
  };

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
    this.#refuse(refusalText(now.code, now.limit));
  }

  async #send(upload: VideoUpload, file: File): Promise<void> {
    if (this.#left) {
      return;
    }
    const mine = new AbortController();
    this.#run = mine;
    this.#file = file;
    const { tools } = this;
    const pace = createPace();
    const show = (progress: Progress, secondsLeft: number | null) =>
      this.#set({ stage: { kind: 'sending', upload, progress, secondsLeft }, problem: null });
    show(progressOf(upload), null);
    // A paused run may still wait for an answer, and holds the lock that keeps other tabs out.
    await this.#ended;
    const running = tools.alone(upload.uploadId, () =>
      runUpload({
        upload,
        file,
        api: this.#api(),
        wait: tools.wait,
        signal: mine.signal,
        onProgress: (progress) => {
          if (!mine.signal.aborted) {
            show(progress, pace.secondsLeft(tools.now(), progress.sentBytes, progress.totalBytes));
          }
        },
      }),
    );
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
      this.#set({ stage: { kind: 'done', course: end.course }, problem: null });
      return;
    }
    if (end.kind === 'stopped') {
      if (end.code === CAN_CARRY_ON && this.#state.stage.kind === 'sending') {
        this.#pauseWith(refusalText(end.code));
        return;
      }
      if (end.code === PUBLISHED_MEANWHILE) {
        this.#wasPublished = true;
        this.#set({ stage: { kind: 'asking', upload }, problem: null, live: true });
        return;
      }
      if (hasEnded(end.code)) {
        this.#drop(upload.uploadId);
      }
      this.#refuse(refusalText(end.code, end.limit));
    }
  }

  #pauseWith(problem: string | null): void {
    const { stage } = this.#state;
    if (stage.kind === 'sending') {
      this.#set({ stage: { ...stage, kind: 'paused', secondsLeft: null }, problem });
    }
  }

  readonly pause = (): void => {
    this.#run?.abort();
    this.#pauseWith(null);
  };

  readonly resume = async (): Promise<void> => {
    const { stage } = this.#state;
    if ((stage.kind === 'paused' || stage.kind === 'asking') && this.#file) {
      this.#set({ stage: { kind: 'starting', fileName: stage.upload.fileName }, problem: null });
      await this.#carryOn(stage.upload, this.#file);
    }
  };

  /** Removes what was sent. The course stays as it is. */
  readonly cancel = async (uploadId: string): Promise<void> => {
    const { stage } = this.#state;
    const isMine = uploadAt(stage)?.uploadId === uploadId;
    if (isMine) {
      this.pause();
    }
    const result = await cancelOrFind(this.tools, uploadId);
    if (result === 'unknown') {
      this.#set({ problem: C.notCancelled, said: '' });
      return;
    }
    this.#drop(uploadId);
    const canceled = result === 'canceled';
    const next: Stage = canceled ? { kind: 'choosing' } : { kind: 'done', course: result };
    this.#set({
      problem: !isMine && !canceled ? C.doneTitle : null,
      said: canceled ? C.cancelled : '',
      ...(isMine ? { stage: next } : {}),
    });
  };
}
