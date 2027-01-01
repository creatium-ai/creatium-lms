import { MAX_NOTE_LENGTH, type LearnerNote, type NotePlace } from '@open-lms/contracts';
import { isTransient, type ClientFailure, type ClientResult } from '../_client/learner-api';
import type { changeNote, createNote, readNote } from '../_client/notes';
import {
  cleaned,
  EMPTY,
  isSame,
  newId,
  placeOf,
  refusalOf,
  wordsOf,
  type Draft,
  type SaveStatus,
} from './note-draft';

export interface SaverView {
  draft: Draft;
  status: SaveStatus;
  /** As it was last kept. Null for a note that never was. */
  note: LearnerNote | null;
  /** What somebody else wrote over it: the person themselves, in another tab. */
  theirs: LearnerNote | null;
  /** A request is on its way without these words. They go after its answer, if the page is there. */
  behind: boolean;
}

export interface SaverCalls {
  create: typeof createNote;
  change: typeof changeNote;
  read: typeof readNote;
}

/** The answer for a note whose course the person does not see any more. */
const NO_PLACE = {
  ok: false as const,
  failure: { code: 'not_found', status: 404, requestId: null },
};
/** Nothing can be saved while a company moves in here. It passes by itself. */
const MOVING = 'move_finishing';
const AFTER_TYPING_MS = 900;
const AGAIN_MS = [2000, 5000, 10_000, 30_000];
/** Only the person can go on from these: nothing is sent until they chose. */
const WAITS_FOR_A_CHOICE: ReadonlySet<SaveStatus> = new Set(['changed', 'deleted']);

/**
 * Saves one note while it is being written. One request at a time, each on the version before it,
 * so words written elsewhere are never written over.
 */
export class NoteSaver {
  private now: SaverView;
  private id = newId();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** The words of the request that is on its way. */
  private sent: Draft | null = null;
  private left = false;
  private tries = 0;
  /** Sent without an answer: each can have arrived. */
  private unanswered: Draft[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(
    /** Where a new note goes. */
    private place: NotePlace | null,
    note: LearnerNote | null,
    private readonly calls: SaverCalls,
    private readonly onKept: (note: LearnerNote) => void,
  ) {
    this.now = {
      draft: note ? wordsOf(note) : EMPTY,
      status: 'idle',
      note,
      theirs: null,
      behind: false,
    };
  }

  readonly view = (): SaverView => this.now;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  write(draft: Draft): void {
    this.set({ draft: { ...draft, text: cleaned(draft.text) } });
    if (!WAITS_FOR_A_CHOICE.has(this.now.status)) {
      this.tries = 0;
      this.judge();
    }
  }

  /** Sends what still waits. It arrives also when the page goes away. */
  flush(): void {
    if (this.timer !== null) {
      void this.save();
    }
  }

  /** The field is gone: nobody is left to choose, so nothing is thrown away. */
  leave(): void {
    this.left = true;
    this.keepBoth();
    this.flush();
  }

  /** Back again, or still there after all. */
  stay(): void {
    this.left = false;
  }

  /** The words of the other place first, then the ones typed here. */
  keepBoth(): void {
    const { theirs, draft } = this.now;
    if (theirs === null) {
      return;
    }
    const text = `${theirs.text}\n\n${draft.text}`;
    this.set({ note: theirs, theirs: null, status: 'idle' });
    this.write({ text, atSeconds: theirs.atSeconds ?? draft.atSeconds });
  }

  useTheirs(): void {
    const { theirs } = this.now;
    if (theirs !== null) {
      this.set({ note: theirs, theirs: null, draft: wordsOf(theirs), status: 'saved' });
    }
  }

  /** The note was deleted elsewhere, and these words are to stay: as a new one. */
  saveAgain(): void {
    const { note } = this.now;
    this.id = newId();
    this.place = note && placeOf(note);
    this.set({ note: null, status: 'idle' });
    this.judge();
  }

  private set(change: Partial<SaverView>): void {
    const now = { ...this.now, ...change };
    this.now = { ...now, behind: this.isBehind(now.draft) };
    this.listeners.forEach((listener) => listener());
  }

  /** An empty field is never sent, so nothing of it is lost. */
  private isBehind(draft: Draft): boolean {
    return this.sent !== null && draft.text.trim() !== '' && !isSame(this.sent, draft);
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private saveIn(ms: number): void {
    this.stopTimer();
    this.timer = setTimeout(() => void this.save(), this.left ? 0 : ms);
  }

  /** What to do with the words as they are now. */
  private judge(): void {
    const { draft, note } = this.now;
    this.stopTimer();
    if (draft.text.trim() === '') {
      this.set({ status: note === null ? 'idle' : 'empty' });
    } else if (draft.text.length > MAX_NOTE_LENGTH) {
      this.set({ status: 'too_long' });
    } else if (note !== null && isSame(note, draft)) {
      this.set({ status: 'saved' });
    } else {
      this.set({ status: 'saving' });
      this.saveIn(AFTER_TYPING_MS);
    }
  }

  private send(draft: Draft): Promise<ClientResult<LearnerNote>> {
    const options = { keepalive: true };
    const { note } = this.now;
    if (note !== null) {
      return this.calls.change(note.id, { ...draft, version: note.version }, options);
    }
    return this.place === null
      ? Promise.resolve(NO_PLACE)
      : this.calls.create({ ...draft, ...this.place, id: this.id }, options);
  }

  private async save(): Promise<void> {
    this.stopTimer();
    if (this.sent !== null) {
      return;
    }
    const { draft } = this.now;
    this.sent = draft;
    const result = await this.send(draft);
    if (result.ok) {
      this.sent = null;
      this.kept(result.data);
      return;
    }
    await this.missed(result.failure, draft);
    this.sent = null;
    this.set({});
  }

  private kept(note: LearnerNote): void {
    this.tries = 0;
    this.unanswered = [];
    this.set({ note });
    this.onKept(note);
    // More was typed in the meantime, or an older try of the same note had arrived.
    this.judge();
  }

  private async missed(failure: ClientFailure, sent: Draft): Promise<void> {
    if (isTransient(failure) || failure.code === MOVING) {
      this.unanswered.push(sent);
      this.tryLater();
      return;
    }
    const { note } = this.now;
    if (note !== null && failure.status === 409) {
      // Nothing of it arrived, so leaving the page now would lose it.
      this.sent = EMPTY;
      this.set({});
      await this.compare(note.id);
      return;
    }
    this.set({ status: refusalOf(failure, note === null) });
  }

  private tryLater(): void {
    const wait = AGAIN_MS[Math.min(this.tries, AGAIN_MS.length - 1)] ?? 0;
    this.tries += 1;
    this.set({ status: 'retrying' });
    this.stopTimer();
    this.timer = setTimeout(() => void this.save(), wait);
  }

  /** The note has another version than the one these words were written on. */
  private async compare(id: string): Promise<void> {
    const found = await this.calls.read(id);
    if (!found.ok) {
      if (isTransient(found.failure)) {
        this.tryLater();
      } else {
        this.set({ status: refusalOf(found.failure, false) });
      }
      return;
    }
    const theirs = found.data;
    if (this.unanswered.some((sent) => isSame(theirs, sent))) {
      // It was this tab: the answer got lost on the way.
      this.kept(theirs);
      return;
    }
    this.set({ status: 'changed', theirs });
    if (this.left) {
      this.keepBoth();
    }
  }
}
