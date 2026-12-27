import { isDeepStrictEqual } from 'node:util';
import { type Log } from '../http/request-context.js';
import { noMailer, type Mailer, type MailMessage, type MailResult } from './mailer.js';
import { checkedSmtpSettings, mailSettings, type SmtpSettings } from './settings.js';
import { smtpMailer, type SmtpMailer } from './smtp.js';

type Env = Readonly<Record<string, string | undefined>>;
type ReadSettings = () => Promise<SmtpSettings | undefined>;
const REFRESH_MS = 30_000;

export interface LiveMailer extends Mailer {
  /** The server's environment takes precedence over any saved settings. */
  readonly server: boolean;
  /** Called once the database is ready, before the first request. */
  start(read: ReadSettings, log: Log): Promise<void>;
  /**
   * For after a change to the saved settings. Once it is done, mail goes out with what was saved
   * when it was called, or later. A read that fails is logged, and the next one mends it.
   */
  refresh(): Promise<void>;
  close(): void;
}

class RunningMail implements LiveMailer {
  readonly server: boolean;
  #settings?: SmtpSettings;
  #pool?: SmtpMailer;
  #timer?: NodeJS.Timeout;
  #closed = false;
  #source?: { read: ReadSettings; log: Log };
  #lastRead: Promise<void> = Promise.resolve();
  #waiting?: Promise<void>;

  constructor(settings: SmtpSettings | undefined) {
    this.server = settings !== undefined;
    this.#pool = settings && smtpMailer(settings);
  }

  get configured(): boolean {
    return this.#pool !== undefined;
  }

  send(message: MailMessage): Promise<MailResult> {
    return (this.#pool ?? noMailer).send(message);
  }

  refresh(): Promise<void> {
    // One read after the other, so an older one never comes last. A read under way may have begun
    // before the change it is asked for. One that still waits will see it.
    if (!this.#waiting) {
      this.#waiting = this.#lastRead.then(() => {
        this.#waiting = undefined;
        return this.#readSaved();
      });
      this.#lastRead = this.#waiting;
    }
    return this.#waiting;
  }

  async #readSaved(): Promise<void> {
    if (!this.#source || this.#closed) {
      return;
    }
    const { read, log } = this.#source;
    try {
      this.#use(await read());
    } catch {
      // A database or decryption error can contain private details.
      log({
        level: 'warn',
        msg: 'Could not read saved mail settings. Keeping current settings.',
      });
    }
  }

  #use(settings: SmtpSettings | undefined): void {
    const next = settings && checkedSmtpSettings(settings);
    if (this.#closed || isDeepStrictEqual(this.#settings, next)) {
      return;
    }
    const pool = next && smtpMailer(next);
    this.#pool?.close();
    this.#pool = pool;
    this.#settings = next;
  }

  async start(read: ReadSettings, log: Log): Promise<void> {
    if (this.server || this.#timer || this.#closed) {
      return;
    }
    this.#source = { read, log };
    this.#timer = setInterval(() => void this.refresh(), REFRESH_MS);
    this.#timer.unref();
    await this.refresh();
  }

  close(): void {
    this.#closed = true;
    clearInterval(this.#timer);
    this.#pool?.close();
    this.#pool = undefined;
    this.#settings = undefined;
  }
}

/** Check the environment synchronously so a partial configuration still stops startup. */
export function startMail(env: Env): LiveMailer {
  return new RunningMail(mailSettings(env));
}
