import type { NotificationPeople } from '@open-lms/contracts';
import { Button, ChevronLeftIcon, Notice, PageHeader } from '@open-lms/maker-ui';
import { useEffect, useRef, useState } from 'react';
import { Back } from '../../../_ui/settings-styles';
import { peopleAction } from './audience-actions';
import { choose, countPeople, path, save, write } from './copy';
import type { Person } from './draft';
import { personLabel } from './SelectionWarning';
import { Filters, type Filter } from './Filters';
import { NameGroup } from './GroupPicker';
import { PeopleList, Screen } from './screen-styles';
import { Buttons } from './styles';

interface Props {
  initial: Person[];
  close: (people?: Person[]) => void;
}
const status = 'status';
const max = 500;
const first: string[] = [];

function useMatches() {
  const [filter, set] = useState<Filter>({});
  const [trail, move] = useState(first);
  const [page, show] = useState<NotificationPeople | null>();
  const cursor = trail.at(-1);
  const results = useRef<HTMLDivElement>(null);
  const paging = useRef(false);
  useEffect(() => {
    if (paging.current && page !== undefined) {
      paging.current = false;
      results.current?.focus();
    }
  }, [page]);
  useEffect(() => {
    let live = true;
    void peopleAction({ ...filter, limit: 25, cursor })
      .catch(() => null)
      .then((result) => {
        if (live) {
          show(result);
        }
      });
    return () => {
      live = false;
    };
  }, [filter, cursor]);
  function go(next: string[], focus = true) {
    paging.current = focus;
    show(undefined);
    move(next);
  }
  function change(value: Filter) {
    set((current) => ({ ...current, ...value }));
    go(first, false);
  }
  return { filter, change, trail, go, page, results };
}

type Selection = { ids: Set<string>; toggle: (person: Person) => void };
function Matches({ ids, toggle }: Selection) {
  const { filter, change, page, go, trail, results } = useMatches();
  const next = page?.nextCursor;
  return (
    <>
      <Filters value={filter} change={change} />
      <div ref={results} role="region" aria-label="People" tabIndex={-1}>
        {!page && (
          <span role={status}>
            {page === null ? 'Could not load people. Try another search.' : 'Loading people'}
          </span>
        )}
        {page?.items.length === 0 && <span role={status}>No people found.</span>}
        {!!page?.items.length && <Checks {...{ ids, toggle, items: page.items }} />}
      </div>
      {(!!next || trail.length > 0) && (
        <Buttons>
          <Button
            variant="secondary"
            disabled={!trail.length}
            onClick={() => go(trail.slice(0, -1))}
          >
            Previous
          </Button>
          <Button variant="secondary" disabled={!next} onClick={() => next && go([...trail, next])}>
            Next
          </Button>
        </Buttons>
      )}
    </>
  );
}

function Checks({ ids, toggle, items }: Selection & Pick<NotificationPeople, 'items'>) {
  return (
    <PeopleList>
      {items.map((person) => {
        const { id, name, email, team } = person;
        const checked = ids.has(id);
        return (
          <label key={id}>
            <input
              type="checkbox"
              aria-label={personLabel(person)}
              checked={checked}
              disabled={!checked && ids.size === max}
              onChange={() => toggle(person)}
            />
            <span>
              {name}
              {name !== email && <small>{email}</small>}
            </span>
            <small>{team}</small>
          </label>
        );
      })}
    </PeopleList>
  );
}
function GoBack({ close }: Pick<Props, 'close'>) {
  return (
    <Back
      href={path}
      onClick={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <ChevronLeftIcon size={16} />
      {write}
    </Back>
  );
}
function Saved({ text }: { text: string }) {
  return (
    text && (
      <Notice role={status} tone="info">
        {text}
      </Notice>
    )
  );
}
function useSearchFocus() {
  const area = useRef<HTMLDivElement>(null);
  // The button that opened the dialog is off when nobody is left, so the search takes the focus.
  const focus = () => requestAnimationFrame(() => area.current?.querySelector('input')?.focus());
  return { area, focus };
}
export function People({ initial, close }: Props) {
  const [people, set] = useState(initial);
  const ids = new Set(people.map((p) => p.id));
  const [saving, ask] = useState(false);
  const [saved, say] = useState('');
  const { area, focus } = useSearchFocus();
  const toggle = (person: Person) =>
    set(ids.has(person.id) ? people.filter((p) => p.id !== person.id) : [...people, person]);
  function change(remaining: Person[]) {
    set(remaining);
    ask(remaining.length > 0);
    if (!remaining.length) {
      focus();
    }
  }
  function savedGroup(group?: { name: string }) {
    ask(false);
    say(group ? `Saved ${group.name}.` : '');
  }
  return (
    <Screen>
      <PageHeader title={choose} breadcrumbs={<GoBack close={close} />} />
      <div ref={area}>
        <Matches ids={ids} toggle={toggle} />
        {ids.size === max && <p role={status}>You can choose up to 500 people.</p>}
        <Saved text={saved} />
        <Buttons style={{ marginTop: 24 }}>
          <Button variant="tertiary" edge="start" disabled={!ids.size} onClick={() => ask(true)}>
            {save}
          </Button>
          <Button disabled={!ids.size} onClick={() => close(people)}>
            Use {countPeople(ids.size)}
          </Button>
        </Buttons>
      </div>
      {saving && <NameGroup selection={{ people, change }} close={savedGroup} />}
    </Screen>
  );
}
