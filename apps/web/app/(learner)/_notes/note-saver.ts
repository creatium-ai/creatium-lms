import { MAX_NOTE_LENGTH, type LearnerNote, type NotePlace } from '@open-lms/contracts';
import type { ClientFailure, ClientResult } from '../_client/learner-api';
import { cutNote } from './cut-note';
import {
  bothOf,
  cleaned,
  EMPTY,
  isSame,
  newId,
  placeOf,
  refusalOf,
  type Draft,
  type SaveStatus,
} from './note-draft';
import { SaverBase } from './saver-base';
import { NO_PLACE, passes, type SaverCalls } from './saver-calls';

const AFTER_TYPING_MS = 900;
const AGAIN_MS = [2000, 5000, 10_000, 30_000];
/** Only the person can go on from these: nothing is sent until they chose. */
const WAITS_FOR_A_CHOICE: ReadonlySet<SaveStatus> = new Set(['changed', 'deleted']);

/**
 * Saves one note while it is being written. One request at a time, each on the version before it,
 * so words written elsewhere are never written over.
 */
export class NoteSaver extends SaverBase {
  private id = newId();
  private tries = 0;
  /** Sent without an answer: each can have arrived. */
  private unanswered: Draft[] = [];

  constructor(
    /** Where a new note goes. */
    private place: NotePlace | null,
    note: LearnerNote | null,
    private readonly calls: SaverCalls,
    private readonly onKept: (note: LearnerNote) => void,
  ) {
    super(note);
  }

  write(draft: Draft): void {
    this.set({ draft: { ...draft, text: cleaned(draft.text) } });
    if (!WAITS_FOR_A_CHOICE.has(this.now.status)) {
      this.tries = 0;
      this.judge();
    }
  }

  /** Sends what still waits. It arrives also when the page goes away. */
  flush(): void {
    if (this.isWaiting()) {
      void this.save();
    }
  }

  /** The field is gone: nobody is left to choose, so nothing is thrown away. */
  leave(): void {
    this.left = true;
    this.choose();
    if (this.now.status === 'too_long') {
      this.judge();
    }
    this.flush();
  }

  /** The person wants nothing of it any more: it was deleted elsewhere, and stays so. */
  letGo(): void {
    this.stopTimer();
    this.set({ draft: EMPTY, status: 'idle' });
  }

  /** Back again, or still there after all. */
  stay(): void {
    this.left = false;
  }

  /** One note with the words of both. */
  keepBoth(): void {
    const { theirs, draft } = this.now;
    if (theirs === null) {
      return;
    }
    const text = bothOf(theirs, draft);
    this.set({ note: theirs, theirs: null, status: 'idle' });
    this.write({ text, atSeconds: theirs.atSeconds ?? draft.atSeconds });
  }

  /** The note was deleted elsewhere, and these words are to stay: as a new one. */
  saveAgain(): void {
    const { note } = this.now;
    this.id = newId();
    this.place = note && placeOf(note);
    this.set({ note: null, status: 'idle' });
    this.judge();
  }

  /** What the person would be asked, once nobody is there to answer: every word is kept. */
  private choose(): void {
    const { theirs, draft, status } = this.now;
    const isTooLong = theirs !== null && bothOf(theirs, draft).length > MAX_NOTE_LENGTH;
    if (isTooLong) {
      // The two do not fit in one note. The other one is kept as it is, and this one beside it.
      this.set({ theirs: null });
    }
    if (isTooLong || status === 'deleted') {
      this.saveAgain();
    } else {
      this.keepBoth();
    }
  }

  private saveIn(ms: number): void {
    this.startTimer(() => void this.save(), this.left ? 0 : ms);
  }

  /** What to do with the words as they are now. */
  private judge(): void {
    const { draft, note } = this.now;
    this.stopTimer();
    if (draft.text.trim() === '') {
      this.set({ status: note === null ? 'idle' : 'empty' });
    } else if (draft.text.length > MAX_NOTE_LENGTH && !this.left) {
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

  /** The words after the ones just kept, if they were too many for one note, go into another. */
  private goOn(note: LearnerNote): void {
    const { draft } = this.now;
    const [part, rest] = cutNote(draft.text);
    if (this.left && rest !== '' && note.text === part) {
      this.id = newId();
      this.place = placeOf(note) ?? this.place;
      this.set({ note: null, draft: { ...draft, text: rest } });
    }
  }

  private async save(): Promise<void> {
    this.stopTimer();
    if (this.sent !== null) {
      return;
    }
    // A new note that was tried before can be there already, with the words of that try.
    const isFirst = this.now.note !== null || this.unanswered.length === 0;
    const draft = this.takeWords();
    const result = await this.send(draft);
    if (result.ok) {
      this.sent = null;
      // These words were taken, in whatever form they are kept: they are never sent again.
      this.kept(isFirst ? { ...result.data, ...draft } : result.data);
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
    this.goOn(note);
    // More was typed in the meantime, or an older try of the same note had arrived.
    this.judge();
  }

  private async missed(failure: ClientFailure, sent: Draft): Promise<void> {
    if (passes(failure)) {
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
    this.refused(refusalOf(failure, note === null));
  }

  private refused(status: SaveStatus): void {
    this.set({ status });
    if (this.left && status === 'deleted') {
      this.choose();
    }
  }

  private tryLater(): void {
    const wait = AGAIN_MS[Math.min(this.tries, AGAIN_MS.length - 1)] ?? 0;
    this.tries += 1;
    this.set({ status: 'retrying' });
    this.startTimer(() => void this.save(), wait);
  }

  /** The note has another version than the one these words were written on. */
  private async compare(id: string): Promise<void> {
    const found = await this.calls.read(id);
    if (!found.ok) {
      if (passes(found.failure)) {
        this.tryLater();
      } else {
        this.refused(refusalOf(found.failure, false));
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
      this.choose();
    }
  }
}
