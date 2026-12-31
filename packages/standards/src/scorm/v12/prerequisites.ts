import { LESSON_STATUSES, type LessonStatus } from './vocabulary.js';

export type Prerequisite =
  | { id: string; status?: LessonStatus }
  | { not: Prerequisite }
  | { minimum: number; of: Prerequisite[] };
export type RuleProblem =
  'syntax' | 'status' | 'depth' | 'length' | 'impossible' | 'complex' | 'duplicate';
export type ParsedRule = { ok: true; rule: Prerequisite } | { ok: false; reason: RuleProblem };

const MAX_LENGTH = 2048;
const MAX_DEPTH = 24;
const ID = /^[\p{L}\p{N}_.:-]+$/u;
const TOKEN = /[\p{L}\p{N}_.:-]+|<>|"[^"]*"|'[^']*'|\S/gu;

class Invalid extends Error {
  constructor(readonly reason: RuleProblem) {
    super(reason);
  }
}

function statusOf(token: string): LessonStatus {
  if (!/^["']/.test(token)) {
    throw new Invalid('syntax');
  }
  const value = token.slice(1, -1).toLowerCase();
  const status = LESSON_STATUSES.find((s) => s === value || s[0] === value);
  if (!status) {
    throw new Invalid('status');
  }
  return status;
}

class Reader {
  private at = 0;
  constructor(private readonly tokens: string[]) {}
  take(token: string) {
    if (this.tokens[this.at] !== token) {
      return false;
    }
    this.at++;
    return true;
  }
  private need(token: string) {
    if (!this.take(token)) {
      throw new Invalid('syntax');
    }
  }
  private id() {
    const id = this.tokens[this.at++];
    if (!id || !ID.test(id)) {
      throw new Invalid('syntax');
    }
    return id;
  }
  private set(count?: number): Prerequisite {
    this.need('{');
    const ids = new Set<string>();
    do {
      const id = this.id();
      if (ids.has(id)) {
        throw new Invalid('duplicate');
      }
      ids.add(id);
    } while (this.take(','));
    this.need('}');
    const minimum = count ?? ids.size;
    if (minimum < 1 || minimum > ids.size) {
      throw new Invalid('impossible');
    }
    return { minimum, of: [...ids].map((id) => ({ id })) };
  }
  private term(depth: number): Prerequisite {
    if (depth > MAX_DEPTH) {
      throw new Invalid('depth');
    }
    if (this.take('~')) {
      return { not: this.term(depth + 1) };
    }
    if (this.take('(')) {
      const rule = this.expression(depth + 1);
      this.need(')');
      return rule;
    }
    if (this.tokens[this.at] === '{') {
      return this.set();
    }
    const id = this.id();
    if (/^\d+$/.test(id) && this.take('*')) {
      return this.set(Number(id));
    }
    return this.comparison(id);
  }
  private comparison(id: string): Prerequisite {
    if (this.take('=')) {
      return { id, status: statusOf(this.tokens[this.at++] ?? '') };
    }
    if (this.take('<>')) {
      return { not: { id, status: statusOf(this.tokens[this.at++] ?? '') } };
    }
    return { id };
  }
  expression(depth: number, op = '|'): Prerequisite {
    const next = () => (op === '|' ? this.expression(depth, '&') : this.term(depth));
    const of = [next()];
    while (this.take(op)) {
      of.push(next());
    }
    return of.length === 1 ? of[0] : { minimum: op === '|' ? 1 : of.length, of };
  }
  done() {
    return this.at === this.tokens.length;
  }
}

export function parsePrerequisite(script: unknown): ParsedRule {
  if (typeof script !== 'string') {
    return { ok: false, reason: 'syntax' };
  }
  if (script.length > MAX_LENGTH) {
    return { ok: false, reason: 'length' };
  }
  try {
    const reader = new Reader(script.match(TOKEN) ?? []);
    const rule = reader.expression(0);
    return reader.done() ? { ok: true, rule } : { ok: false, reason: 'syntax' };
  } catch (error) {
    return { ok: false, reason: error instanceof Invalid ? error.reason : 'syntax' };
  }
}
