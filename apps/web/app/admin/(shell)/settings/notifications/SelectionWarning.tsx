import { Button, Notice } from '@open-lms/maker-ui';
import type { Person } from './draft';

export type Problem = string | { unavailable: Person[]; remaining: Person[] };
export type Selection = { people: Person[]; change: (people: Person[]) => void };

export function personLabel({ name, email }: Person) {
  return name === email ? email : `${name} (${email})`;
}

export function rejected(
  result: { kind: string; paths?: string[] } | null,
  prefix: string,
  people: Person[],
) {
  if (result?.kind !== 'not_found' || !result.paths) {
    return;
  }
  const paths = new Set(result.paths);
  const unavailable = people.filter((_, i) => paths.has(prefix + i));
  if (unavailable.length) {
    return { unavailable, remaining: people.filter((_, i) => !paths.has(prefix + i)) };
  }
}

type Purpose = 'message' | 'group';
const cannot = {
  message: 'can no longer get this notification.',
  group: 'can no longer be in a group.',
};

function Names({ people, purpose }: { people: Person[]; purpose: Purpose }) {
  return (
    <>
      {people.length === 1 ? 'This person' : 'These people'} {cannot[purpose]}
      {people.map((person) => (
        <span key={person.id}>
          <br />
          {personLabel(person)}
        </span>
      ))}
    </>
  );
}

type Props = { error: Problem; change: Selection['change']; purpose?: Purpose };

export function SelectionWarning({ error, change, purpose = 'message' }: Props) {
  if (!error) {
    return null;
  }
  const action = typeof error !== 'string' && (
    <Button type="button" variant="tertiary" onClick={() => change(error.remaining)}>
      Remove unavailable people
    </Button>
  );
  return (
    <Notice tone="warning" role="alert" action={action}>
      {typeof error === 'string' ? error : <Names people={error.unavailable} purpose={purpose} />}
    </Notice>
  );
}
