import { wrongCounts } from './counts.js';
import { type Answers } from './reads.js';

/** These tell what there was, and one answers for any id. */
const TELLS = /^\/(audit-events|admin\/items|(people\/[^/]+|me)\/data-export)/;
const NAME = /^(name|title|displayName|label)$/;
const WENT_WRONG = 500;
const isId = (value: string) => value.length === 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'.length;

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    // A file, or a picture.
    return undefined;
  }
};

/** Where an answer has nothing in place of a name. Someone without one is shown by their email. */
function nameless(value: unknown, at = ''): string[] {
  if (value === null || typeof value !== 'object') {
    return NAME.test(at.split('.').at(-1) ?? '') && !value ? [at] : [];
  }
  const { id, email } = value as { id?: string; email?: string };
  return Object.entries(value)
    .filter(([key]) => !(key === 'displayName' && email))
    .flatMap(([key, inner]) => nameless(inner, `${id === undefined ? at : `${at} ${id}`}.${key}`));
}

export const names = (text: string, one: string): boolean =>
  isId(one) ? text.includes(one) : text.includes(`"${one}"`);

/** What was named nowhere before, so that it says nothing that it is named nowhere now. */
export const neverNamed = (before: Answers[], gone: string[]): string[] => {
  const all = before.flatMap((one) => [...one].filter(([path]) => !TELLS.test(path)));
  return gone.filter((one) => !all.some(([, { text }]) => names(text, one)));
};

interface Taken {
  gone: string[];
  /** The addresses that may still name it. */
  keptIn: string[];
}

/** What is wrong with the answers one reader gets, after `gone` was taken away. */
export function faultsIn(now: Answers, before: Answers, { gone, keptIn }: Taken): string[] {
  const read = (path: string) => {
    const answer = now.get(path);
    return answer?.status === 200 ? (parsed(answer.text) as never) : undefined;
  };
  const each = [...now].flatMap(([path, { status, text }]) => {
    if (status >= WENT_WRONG) {
      return [`${path}: ${status}`];
    }
    if (status !== 200 || TELLS.test(path)) {
      return [];
    }
    const was = nameless(parsed(before.get(path)?.text ?? ''));
    const unnamed = nameless(parsed(text)).filter((at) => !was.includes(at));
    return [
      ...gone
        .filter((one) => !keptIn.includes(path) && names(text, one))
        .map((one) => `${path} names ${one}`),
      ...unnamed.map((at) => `${path} has no name at ${at}`),
    ];
  });
  return [...each, ...wrongCounts(read)];
}
