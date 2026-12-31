import { Button, ChevronLeftIcon, Notice, PageHeader } from '@open-lms/maker-ui';
import type { NotificationPeople } from '@open-lms/contracts';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Back } from '../../../_ui/settings-styles';
import { Chosen } from './Chosen';
import { useMatches } from './useMatches';
import { max, narrow, useSelection, type Selection } from './useSelection';
import { choose, countPeople, path, save, write } from './copy';
import type { Person } from './draft';
import { personLabel } from './SelectionWarning';
import { Filters, type Filter } from './Filters';
import { NameGroup } from './GroupPicker';
import { PeopleList, Screen } from './screen-styles';
import { Buttons } from './styles';

interface Props {
  initial: Person[];
  close: (people: Person[]) => void;
}
const status = 'status';
const secondary = 'secondary';

type Bulk = { selection: Selection; filter: Filter; page: NotificationPeople };
function ChooseAll({ selection, filter, page }: Bulk) {
  const total = page.total ?? 0;
  const { busy, clear, choose, error } = selection;
  const hint = total > max ? narrow : error;
  return (
    <Buttons>
      <Button
        variant="tertiary"
        edge="start"
        aria-disabled={busy}
        aria-describedby="choice-status"
        onClick={() => void choose(filter, page)}
      >
        {clear ? 'Clear these' : 'Choose all ' + total}
      </Button>
      <span id="choice-status" role={status}>
        {busy ? 'Choosing people' : hint}
      </span>
    </Buttons>
  );
}
function Matches(selection: Selection) {
  const { ids, toggle, reset, isOld } = selection;
  function apply(value: Filter) {
    reset();
    change(value);
  }
  const { filter, change, page, go, trail, results } = useMatches();
  const readAgain = useEffectEvent(() => go([]));
  useEffect(() => {
    if (isOld) {
      readAgain();
    }
  }, [isOld]);
  const next = page?.nextCursor;
  return (
    <>
      <Filters value={filter} change={apply} />
      {!!page?.total && <ChooseAll {...{ selection, filter, page }} />}
      <div ref={results} role="region" aria-label="People" tabIndex={-1}>
        {page === undefined && <span role={status}>Loading people</span>}
        {page === null && (
          <Buttons>
            <span role={status}>Could not load people.</span>
            <Button variant={secondary} onClick={() => go([...trail])}>
              Try again
            </Button>
          </Buttons>
        )}
        {page?.items.length === 0 && <span role={status}>No people found.</span>}
        {!!page?.items.length && <Checks {...{ ids, toggle, items: page.items }} />}
      </div>
      <Pages {...{ next, trail, go }} />
    </>
  );
}

type Paging = Pick<ReturnType<typeof useMatches>, 'trail' | 'go'> & { next?: string | null };
function Pages({ next, trail, go }: Paging) {
  if (!next && !trail.length) {
    return null;
  }
  return (
    <Buttons>
      <Button variant={secondary} disabled={!trail.length} onClick={() => go(trail.slice(0, -1))}>
        Previous
      </Button>
      <Button variant={secondary} disabled={!next} onClick={() => next && go([...trail, next])}>
        Next
      </Button>
    </Buttons>
  );
}

function Checks({ ids, toggle, items }: Pick<Selection, 'ids' | 'toggle'> & { items: Person[] }) {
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
function GoBack({ close, busy }: { close: () => void; busy: boolean }) {
  return (
    <Back
      href={path}
      aria-disabled={busy}
      onClick={(e) => {
        e.preventDefault();
        if (!busy) {
          close();
        }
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
  const { area, focus } = useSearchFocus();
  const selection = useSelection(initial, focus);
  const { people, ids, set, busy } = selection;
  // While everyone is being added, the choice is not complete yet.
  const unready = !ids.size || busy;
  const [saving, ask] = useState(false);
  const [saved, say] = useState('');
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
      <PageHeader title={choose} breadcrumbs={<GoBack busy={busy} close={() => close(people)} />} />
      <div ref={area}>
        <Matches {...selection} />
        <Chosen {...selection} />
        {ids.size === max && <p role={status}>You can choose up to 500 people.</p>}
        <Saved text={saved} />
        <Buttons style={{ marginTop: 24 }}>
          <Button variant="tertiary" edge="start" disabled={unready} onClick={() => ask(true)}>
            {save}
          </Button>
          <Button disabled={unready} onClick={() => close(people)}>
            Use {countPeople(ids.size)}
          </Button>
        </Buttons>
      </div>
      {saving && <NameGroup selection={{ people, change }} close={savedGroup} />}
    </Screen>
  );
}
