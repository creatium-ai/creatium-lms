import { Button } from '@open-lms/maker-ui';
import { useRef, useState } from 'react';
import { countPeople } from './copy';
import { personLabel } from './SelectionWarning';
import type { Selection } from './useSelection';
import { ChosenList } from './screen-styles';

function focusAfterRemoval(
  list: HTMLUListElement | null,
  index: number,
  fallback: HTMLButtonElement | null,
) {
  const buttons = list?.querySelectorAll('button');
  (buttons?.[index + 1] ?? buttons?.[index - 1] ?? fallback)?.focus();
}

export function Chosen({ people, toggle }: Selection) {
  const [open, show] = useState(false);
  const summary = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  return (
    <ChosenList>
      <Button
        ref={summary}
        variant="tertiary"
        edge="start"
        aria-live="polite"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        {countPeople(people.length)} chosen
      </Button>
      {open && (
        <ul ref={list}>
          {people.map((person, index) => (
            <li key={person.id}>
              <span>{personLabel(person)}</span>
              <Button
                variant="tertiary"
                aria-label={'Remove ' + personLabel(person)}
                onClick={() => {
                  focusAfterRemoval(list.current, index, summary.current);
                  toggle(person);
                }}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </ChosenList>
  );
}
