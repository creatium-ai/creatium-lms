'use client';

import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { Button, Checkbox, Notice, SearchField } from '@open-lms/maker-ui';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type JSX,
  type MouseEvent,
  type Ref,
  type RefObject,
} from 'react';
import type { Candidate } from '../_actions/enrol';
import { DueField } from '../_due/DueField';
import { chosenText, ENROL_COPY as C, searchFailed } from './enrol-copy';
import * as S from './styles';
import { useCandidates, type Candidates } from './useCandidates';
import type { Enrolment } from './useEnrolment';

interface ChoosingProps {
  found: Candidates;
  enrolment: Enrolment;
}

interface PersonChoiceProps {
  person: Candidate;
  enrolment: Enrolment;
}

/** Someone without a name goes by their email, which is not said twice. */
function aboutPerson({ name, email, canEnrol }: Candidate): string | undefined {
  const facts = [name === email ? null : email, canEnrol ? null : C.deactivated].filter(Boolean);
  return facts.join('. ') || undefined;
}

function PersonChoice({ person, enrolment }: PersonChoiceProps): JSX.Element {
  return (
    <li>
      <Checkbox
        row
        label={person.name}
        description={aboutPerson(person)}
        checked={enrolment.chosen.has(person.id)}
        disabled={!person.canEnrol}
        onChange={(on) => enrolment.choose([person], on)}
      />
    </li>
  );
}

function Found({
  found,
  enrolment,
  at,
  search,
}: ChoosingProps & {
  at: Ref<HTMLUListElement>;
  search: RefObject<HTMLInputElement | null>;
}): JSX.Element {
  // The retry button disappears immediately. Keep keyboard focus in the search
  // without opening the onscreen keyboard for someone tapping the button.
  function retry(event: MouseEvent) {
    if (event.detail === 0) {
      search.current?.focus();
    }
    found.loadPage();
  }
  if (found.failure && found.next === null) {
    const again = (
      <Button size="sm" variant="secondary" onClick={retry}>
        {C.retry}
      </Button>
    );
    return (
      <Notice tone="warning" role="alert" action={again}>
        {searchFailed(found.failure)}
      </Notice>
    );
  }
  if (!found.loading && found.people.length === 0) {
    return <S.Text role="status">{C.none}</S.Text>;
  }
  return (
    <S.People ref={at} tabIndex={-1} aria-label={C.people} aria-busy={found.loading || undefined}>
      {found.people.map((person) => (
        <PersonChoice key={person.id} person={person} enrolment={enrolment} />
      ))}
    </S.People>
  );
}

function ChoiceBar({ found, enrolment }: ChoosingProps): JSX.Element {
  const { chosen, choose, clear } = enrolment;
  const open = found.people.filter((person) => person.canEnrol);
  // Only people who are on screen: not those of a search that is still being answered.
  const canChoose = open.length > 0 && !found.loading;
  return (
    <S.Bar>
      <S.Text role="status">{found.loading ? C.loading : chosenText(chosen.size)}</S.Text>
      <S.Choices>
        <Button
          size="sm"
          variant="tertiary"
          aria-disabled={canChoose ? undefined : true}
          onClick={() => (canChoose ? choose(open, true) : undefined)}
        >
          {C.chooseShown}
        </Button>
        <Button
          size="sm"
          variant="tertiary"
          aria-disabled={chosen.size === 0 || undefined}
          onClick={clear}
        >
          {C.clear}
        </Button>
      </S.Choices>
    </S.Bar>
  );
}

/** "Show more people" goes away with the last page, so focus moves to the list it was under. */
function useFocusOnLastPage(next: string | null) {
  const list = useRef<HTMLUListElement>(null);
  const before = useRef(next);
  useEffect(() => {
    if (before.current !== null && next === null && document.activeElement === document.body) {
      list.current?.focus();
    }
    before.current = next;
  }, [next]);
  return list;
}

/** Keep offscreen choices. Only a current response can rule someone out before submit. */
function useCurrentChoices(people: Candidate[], enrolment: Enrolment) {
  const prune = useEffectEvent(() => {
    const inactive = people.filter(({ canEnrol, id }) => !canEnrol && enrolment.chosen.has(id));
    if (inactive.length > 0) {
      enrolment.choose(inactive, false);
    }
  });
  useLayoutEffect(() => {
    if (enrolment.step.kind === 'choosing') {
      prune();
    }
  }, [people, enrolment.step.kind]);
}

/** Finding people and ticking them, across as many searches as it takes. */
export function ChoosePeople({ enrolment }: Pick<ChoosingProps, 'enrolment'>): JSX.Element {
  const found = useCandidates();
  useCurrentChoices(found.people, enrolment);
  const list = useFocusOnLastPage(found.next);
  const search = useRef<HTMLInputElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The warning can push the focused button below the dialog footer.
    if (found.failure && more.current === document.activeElement) {
      more.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [found.failure]);
  return (
    <S.Stack>
      <DueField due={enrolment.due} />
      <SearchField
        ref={search}
        aria-label={C.search}
        placeholder={C.search}
        size="md"
        maxLength={MAX_SEARCH_LENGTH}
        onChange={found.search}
      />
      <ChoiceBar found={found} enrolment={enrolment} />
      <Found found={found} enrolment={enrolment} at={list} search={search} />
      {found.next === null ? null : (
        <>
          {found.failure ? (
            <Notice tone="warning" role="alert">
              {C.moreFailed}
            </Notice>
          ) : null}
          <Button ref={more} variant="secondary" loading={found.loading} onClick={found.loadPage}>
            {found.failure ? C.retry : C.more}
          </Button>
        </>
      )}
      <S.Text>{enrolment.due.draft.on ? C.sameDue : C.same}</S.Text>
    </S.Stack>
  );
}
