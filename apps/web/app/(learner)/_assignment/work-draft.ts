import { HandedInWork, withoutControl, type HandInWay } from '@open-lms/contracts';
import type { Trouble } from './copy';

/** What is typed, each way on its own, so a look at the other one loses nothing. */
export interface WorkDraft {
  way: HandInWay;
  text: string;
  link: string;
}

type Checked = { ok: true; work: HandedInWork } | { ok: false; trouble: Trouble };

/** What is typed as it is sent, or what is missing. */
export function checkWork({ way, text, link }: WorkDraft): Checked {
  const typed =
    way === 'text'
      ? { format: 'text', text: withoutControl(text).trim() }
      : { format: 'link', url: link.trim() };
  const work = HandedInWork.safeParse(typed);
  return work.success
    ? { ok: true, work: work.data }
    : { ok: false, trouble: way === 'text' ? 'no_text' : 'no_link' };
}
