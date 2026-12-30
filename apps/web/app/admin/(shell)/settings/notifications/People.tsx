import type { NotificationPeople } from '@open-lms/contracts';
import { Button, ChevronLeftIcon, Notice, PageHeader } from '@open-lms/maker-ui';
import { useEffect, useState } from 'react';
import { Back } from '../../../_ui/settings-styles';
import { peopleAction } from './audience-actions';
import { choose, countPeople, path, save, write } from './copy';
import { Filters, type Filter } from './Filters';
import { NameGroup } from './GroupPicker';
import { PeopleList, Screen } from './screen-styles';
import { Buttons } from './styles';

interface Props {
  initial: string[];
  close: (ids?: string[]) => void;
}
const status = 'status';
const max = 500;
const first: string[] = [];

function useMatches() {
  const [filter, set] = useState<Filter>({});
  const [trail, move] = useState(first);
  const [page, show] = useState<NotificationPeople | null>();
  const cursor = trail.at(-1);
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
  function go(next: string[]) {
    show(undefined);
    move(next);
  }
  function change(value: Filter) {
    set((current) => ({ ...current, ...value }));
    go(first);
  }
  return { filter, change, trail, go, page };
}

type Selection = { ids: string[]; toggle: (id: string) => void };
function Matches({ ids, toggle }: Selection) {
  const { filter, change, page, go, trail } = useMatches();
  const next = page?.nextCursor;
  return (
    <>
      <Filters value={filter} change={change} />
      {!page && (
        <span role={status}>
          {page === null ? 'Could not load people. Try another search.' : 'Loading people'}
        </span>
      )}
      {page?.items.length === 0 && <span role={status}>No people found.</span>}
      {!!page?.items.length && <Checks {...{ ids, toggle, items: page.items }} />}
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
      {items.map(({ id, name, team }) => {
        const checked = ids.includes(id);
        return (
          <label key={id}>
            <input
              type="checkbox"
              aria-label={name}
              checked={checked}
              disabled={!checked && ids.length === max}
              onChange={() => toggle(id)}
            />
            <span>{name}</span>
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
export function People({ initial, close }: Props) {
  const [ids, set] = useState(initial);
  const [saving, ask] = useState(false);
  const [saved, say] = useState('');
  const toggle = (id: string) =>
    set((list) => (list.includes(id) ? list.filter((i) => i !== id) : [...list, id]));
  function savedGroup(group?: { name: string }) {
    ask(false);
    if (group) {
      say(`Saved ${group.name}.`);
    }
  }
  return (
    <Screen>
      <PageHeader title={choose} breadcrumbs={<GoBack close={close} />} />
      <div>
        <Matches ids={ids} toggle={toggle} />
        {ids.length === max && <p role={status}>You can choose up to 500 people.</p>}
        {saved && (
          <Notice role={status} tone="info">
            {saved}
          </Notice>
        )}
        <Buttons style={{ marginTop: 24 }}>
          <Button variant="tertiary" edge="start" disabled={!ids.length} onClick={() => ask(true)}>
            {save}
          </Button>
          <Button disabled={!ids.length} onClick={() => close(ids)}>
            Use {countPeople(ids.length)}
          </Button>
        </Buttons>
      </div>
      {saving && <NameGroup ids={ids} close={savedGroup} />}
    </Screen>
  );
}
