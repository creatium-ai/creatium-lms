import { beginPoll, defer, firstCheck, readForMonitor } from './poll.mjs';
import { DEFAULTS, validOptions } from '../reminders/policy.mjs';
import { visit, reminderDetails, scheduleRows } from './presentation.mjs';
import { wantsReminders } from './account.mjs';
import { saveName } from '../site-name.mjs';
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
  #read = 0;
  #poll;
  #firstCheck;
  #removed = false;
  #notices = new Set();

  constructor(site, actions) {
    this.site = site;
    this.actions = actions;
    this.clock = actions.clock ?? Date.now;
    this.resume();
  }

  invalidate() {
    this.#read += 1;
  }

  resume() {
    this.invalidate();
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

  deliver(verified = false, items = []) {
    if (this.#removed) {
      return;
    }
    const { pause, sites } = this.actions;
    const event = collect(this.site, this.clock(), pause(), verified, sites);
    this.actions.commit();
    if (!event) {
      return;
    }
    if ('needsCheck' in event) {
      return event.needsCheck;
    }
    const company = this.site.id;
    const generation = this.#generation;
    const current = () => generation === this.#generation;
    const notice = this.actions.show(
      event.title,
      () => current() && visit(this, event, company, current),
      reminderDetails(event, items, this.clock()),
    );
    this.#notices.add(notice);
    notice.once('close', () => this.#notices.delete(notice));
  }

  async refresh(automatic = false) {
    const generation = this.#generation;
    if (this.#removed) {
      return null;
    }
    const read = ++this.#read;
    const current = () => generation === this.#generation && read === this.#read;
    const result = await readForMonitor(this, automatic, current);
    if (!current() || result === undefined) {
      return null;
    }
    const home = this.site.homeId ?? this.site.id;
    if (!result || (home && home !== result.id)) {
      if (this.site.id) {
        this.reset(false, !result);
      }
      return null;
    }
    this.site.signedOut = false;
    this.site.homeId = result.id;
    this.site.id = result.id;
    saveName(this.site, result.name, this.actions.renamed);
    this.site.signInNeeded = false;
    this.site.failures = 0;
    this.#firstCheck = 0;
    const now = this.clock();
    updateCourses(this.site, result.items, now);
    this.site.next = nextCheck(now, this.actions.power());
    this.deliver(true, result.items);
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
    return scheduleRows(this.site, batch.items, this.clock());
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
