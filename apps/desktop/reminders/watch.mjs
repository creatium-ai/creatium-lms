import { clearTimeout, setTimeout } from 'node:timers';
import { DEFAULTS, isQuiet, summarize, upcoming, validOptions } from './policy.mjs';

const AGAIN = 15 * 60 * 1000;
const SIGN_IN = 'Open your learner home and sign in before enabling notifications.';
const UNAVAILABLE = 'Could not check your courses. Please try again.';
const ended = (id, snapshot) => snapshot === null || (snapshot && id && snapshot.id !== id);
const later = (task) => {
  const timer = setTimeout(task, AGAIN);
  return () => clearTimeout(timer);
};

// Each instance belongs to a single window. A replaced run cannot show or open anything.
export class CourseWatch {
  #active;
  constructor({ read, show, open, clock = Date.now, schedule = later }) {
    this.read = read;
    this.show = show;
    this.open = open;
    this.clock = clock;
    this.schedule = schedule;
  }

  stop() {
    const run = this.#active;
    this.#active = undefined;
    run?.cancel?.();
    run?.notice?.close();
  }

  async #clicked(run, keys) {
    if (this.#active !== run) {
      return;
    }
    const snapshot = await this.read().catch(() => undefined);
    if (this.#active !== run || !snapshot || snapshot.id !== run.id) {
      return;
    }
    const events = upcoming(snapshot.items, run.options, this.clock(), run.since);
    const valid = events.filter(({ key }) => keys.has(key));
    if (valid.length) {
      this.open(summarize(valid).path);
    }
  }

  #deliver(run, items) {
    const now = this.clock();
    if (isQuiet(run.options, now)) {
      return;
    }
    const events = upcoming(items, run.options, now, run.since);
    const fresh = events.filter(({ key }) => !run.seen.has(key));
    if (fresh.length) {
      run.notice?.close();
      const keys = new Set(fresh.map(({ key }) => key));
      run.notice = this.show(summarize(fresh).title, () => this.#clicked(run, keys));
    }
    run.seen = new Set(events.map(({ key }) => key));
  }

  async #check(run) {
    if (this.#active !== run) {
      return;
    }
    const result = await this.read().catch(() => undefined);
    if (this.#active !== run) {
      return;
    }
    if (ended(run.id, result)) {
      this.stop();
      return SIGN_IN;
    }
    if (!result && !run.id) {
      this.stop();
      return UNAVAILABLE;
    }
    if (result) {
      run.id = result.id;
      try {
        this.#deliver(run, result.items);
      } catch {
        this.stop();
        return UNAVAILABLE;
      }
    }
    run.cancel = this.schedule(() => this.#check(run));
  }

  async save(options) {
    const previous = this.#active;
    if (!options?.enabled) {
      this.stop();
      return;
    }
    if (!validOptions(options)) {
      return 'Select at least one reminder and check your quiet hours.';
    }
    this.stop();
    const run = {
      options,
      id: previous?.id,
      since: previous?.options.assigned ? previous.since : this.clock(),
      seen: previous?.seen ?? new Set(),
    };
    this.#active = run;
    return this.#check(run);
  }

  preferences() {
    return this.#active?.options ?? DEFAULTS;
  }
}
