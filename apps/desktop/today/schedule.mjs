import { clearTimeout, setTimeout } from 'node:timers';
import { available } from '../reminders/policy.mjs';

const DAY = 86400000;

function wait(task, ms) {
  const timer = setTimeout(task, ms);
  return () => clearTimeout(timer);
}

function dated(items, now) {
  const unique = new Map();
  for (const item of items) {
    if (available(item, now) && Number.isFinite(Date.parse(item.dueAt))) {
      unique.set(item.enrolmentId, item);
    }
  }
  return unique;
}

// Lives only as long as the learner window. No timers run until the learner requests one.
export class Schedule {
  #pending = new Map();
  #company;
  #generation = 0;

  constructor({ read, open, present, clock = Date.now, later = wait }) {
    this.read = read;
    this.open = open;
    this.present = present;
    this.clock = clock;
    this.later = later;
  }

  stop() {
    this.#generation += 1;
    this.#company = undefined;
    for (const timer of this.#pending.values()) {
      timer.cancel();
    }
    this.#pending.clear();
  }

  async #courses() {
    const generation = this.#generation;
    const batch = await this.read();
    if (generation !== this.#generation) {
      return null;
    }
    if (!batch || (this.#company && batch.id !== this.#company)) {
      this.stop();
      return null;
    }
    this.#company = batch.id;
    const courses = dated(batch.items, this.clock());
    for (const key of this.#pending.keys()) {
      if (!courses.has(key)) {
        this.remove(key);
      }
    }
    return courses;
  }

  async list() {
    const courses = await this.#courses();
    if (!courses) {
      return null;
    }
    return [...courses.values()]
      .map((item) => ({
        key: item.enrolmentId,
        title: item.course.title || 'Untitled course',
        due: Date.parse(item.dueAt),
        started: item.state === 'in_progress',
        reminder: this.#pending.get(item.enrolmentId)?.at ?? null,
      }))
      .sort((a, b) => a.due - b.due);
  }

  async visit(key) {
    const item = (await this.#courses())?.get(key);
    if (!item) {
      return false;
    }
    this.open('/courses/' + item.course.id);
    return true;
  }

  remove(key) {
    this.#pending.get(key)?.cancel();
    this.#pending.delete(key);
  }

  async remind(key, at) {
    const item = (await this.#courses())?.get(key);
    if (!item || !Number.isSafeInteger(at) || at <= this.clock()) {
      return false;
    }
    if (item.endsAt && at >= Date.parse(item.endsAt)) {
      return false;
    }
    this.remove(key);
    const task = { at };
    this.#pending.set(key, task);
    this.#arm(key, task);
    return true;
  }

  #arm(key, task) {
    const delay = Math.min(DAY, task.at - this.clock());
    task.cancel = this.later(() => this.#fire(key, task), delay);
  }

  async #fire(key, task) {
    if (this.#pending.get(key) !== task) {
      return;
    }
    if (task.at > this.clock()) {
      this.#arm(key, task);
      return;
    }
    const courses = await this.#courses().catch(() => undefined);
    if (this.#pending.get(key) !== task) {
      return;
    }
    if (!courses && this.clock() - task.at < 15 * 60000) {
      task.cancel = this.later(() => this.#fire(key, task), 60000);
      return;
    }
    this.remove(key);
    if (courses?.has(key)) {
      this.present(key);
    }
  }
}
