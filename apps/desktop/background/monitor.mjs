import { beginPoll, defer, firstCheck, readForMonitor } from './poll.mjs';
import { DEFAULTS, validOptions } from '../reminders/policy.mjs';
import { wantsReminders } from './account.mjs';
import {
  activeRows,
  collect,
  configure,
  nextCheck,
  setAlarm,
  signOut,
  updateCourses,
} from './planner.mjs';

const signIn = 'Open your learner home and sign in before enabling notifications.';

// One monitor per saved address. A removed site or a different login invalidates
// even user-initiated reads and clicks already in flight.
export class Monitor {
  #generation = 0;
  #poll;
  #firstCheck;
  #wake = 0;
  #removed = false;
  #notices = new Set();

  constructor(site, actions) {
    this.site = site;
    this.actions = actions;
    this.clock = actions.clock ?? Date.now;
    this.resume();
  }

  resume() {
    this.#wake += 1;
    this.#firstCheck = firstCheck(this.clock(), this.actions.random);
  }

  reset(remove = false, expired = false) {
    this.#generation += 1;
    this.#removed = remove;
    this.#poll = undefined;
    this.dismiss();
    signOut(this.site, expired);
    this.actions.close();
    if (!remove) {
      this.deliver();
    }
  }

  dismiss() {
    for (const notice of this.#notices) {
      notice.close();
    }
    this.#notices.clear();
  }

  deliver(verified = false) {
    if (this.#removed) {
      return;
    }
    const { pause, sites } = this.actions;
    const event = collect(this.site, this.clock(), pause(), verified, sites);
    this.actions.commit();
    if (!event || event.needsCheck) {
      return event?.needsCheck;
    }
    const generation = this.#generation;
    const notice = this.actions.show(event.title, () => {
      if (generation === this.#generation) {
        return this.visit(event);
      }
    });
    this.#notices.add(notice);
    notice.once('close', () => this.#notices.delete(notice));
  }

  async visit(event) {
    if (event.signIn) {
      this.actions.open();
      return;
    }
    const result = await this.refresh().catch(() => null);
    if (!result) {
      return;
    }
    const accessible = new Set(activeRows(this.site, this.clock()).map((item) => item.course.id));
    const ids = event.ids.filter((id) => accessible.has(id));
    if (ids.length) {
      this.actions.open(ids.length === 1 ? '/courses/' + ids[0] : '/courses', result.id);
    }
  }

  async refresh(automatic = false) {
    const generation = this.#generation;
    if (this.#removed) {
      return null;
    }
    const wake = this.#wake;
    const current = () => generation === this.#generation;
    const result = await readForMonitor(this, automatic, current);
    if (!current() || wake !== this.#wake) {
      return null;
    }
    if (!result && !this.site.id) {
      return null;
    }
    if (!result || (this.site.id && this.site.id !== result.id)) {
      this.reset(false, !result);
      return null;
    }
    this.site.signedOut = false;
    this.site.id = result.id;
    this.site.signInNeeded = false;
    this.site.failures = 0;
    this.#firstCheck = 0;
    const now = this.clock();
    updateCourses(this.site, result.items, now);
    this.site.next = nextCheck(now, this.actions.power());
    this.deliver(true);
    return result;
  }

  async tick() {
    if (this.#removed || this.#poll) {
      return;
    }
    const { site } = this;
    const due = this.deliver();
    const power = wantsReminders(site) && beginPoll(this, this.#firstCheck, due);
    if (!power) {
      return;
    }
    const generation = this.#generation;
    this.#poll = this.refresh(true);
    try {
      await this.#poll;
    } catch {
      if (generation === this.#generation) {
        defer(site, power, this.clock());
        this.actions.commit();
      }
    } finally {
      if (generation === this.#generation) {
        this.#poll = undefined;
      }
    }
  }

  async save(options) {
    if (!validOptions(options) && options?.enabled !== false) {
      return 'Select at least one reminder and check your quiet hours.';
    }
    if (options.enabled) {
      try {
        if (!(await this.refresh())) {
          return signIn;
        }
      } catch {
        return 'Could not check your courses. Please try again.';
      }
    } else {
      this.dismiss();
    }
    configure(this.site, validOptions(options) ? options : DEFAULTS, this.clock());
    this.deliver(options.enabled);
  }

  async list() {
    const batch = await this.refresh();
    if (!batch) {
      return null;
    }
    const titles = new Map();
    for (const row of batch.items) {
      if (typeof row?.course?.title === 'string') {
        titles.set(row.enrolmentId, row.course.title.slice(0, 160));
      }
    }
    const reminders = new Map(this.site.alarms.map(({ key, at }) => [key, at]));
    const rows = activeRows(this.site, this.clock()).filter((item) => item.dueAt);
    const dated = new Map(rows.map((row) => [row.enrolmentId, row]));
    return [...dated.values()]
      .map((item) => ({
        key: item.enrolmentId,
        title: titles.get(item.enrolmentId) || 'Untitled course',
        due: Date.parse(item.dueAt),
        started: item.state === 'in_progress',
        reminder: reminders.get(item.enrolmentId) ?? null,
      }))
      .sort((a, b) => a.due - b.due);
  }

  async choose(key, at) {
    if (!(await this.refresh())) {
      return false;
    }
    if (at !== undefined) {
      const saved = setAlarm(this.site, key, at, this.clock());
      this.actions.commit();
      return saved;
    }
    const row = activeRows(this.site, this.clock()).find((row) => row.enrolmentId === key);
    if (row) {
      this.actions.open('/courses/' + row.course.id, this.site.id);
    }
    return Boolean(row);
  }

  cancel(key) {
    this.site.alarms = this.site.alarms.filter((alarm) => alarm.key !== key);
    this.actions.commit();
  }

  preferences() {
    return this.site.options ?? DEFAULTS;
  }
}
