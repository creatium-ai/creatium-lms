import type { JobDetail, JobRole } from '@open-lms/contracts';
import { styled } from '@mui/material/styles';
import { Button, Dialog, Menu } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, type RefObject } from 'react';
import type { ApiResult } from '../../../../_api/admin-call';
import { deleteTitle, jobPage } from '../_actions/jobs';
import { ChangeError } from '../_parts/ChangeError';
import { TITLES } from '../_parts/TeamTabs';
import { PEOPLE_ID } from './JobPeople';
import { useChange } from './useChange';

/** On a phone the header pads the buttons right in it, which leaves no room for the dots. */
const Own = styled('span')({ display: 'inline-flex' });

const UNDONE = "This can't be undone.";

/** What goes with the title. */
function goes({ targets, nextTargetCursor }: JobDetail) {
  const count = targets.length;
  if (count === 0) {
    return 'Nobody has this job title. ' + UNDONE;
  }
  const many = (nextTargetCursor ? 'more than ' : '') + count;
  const skills = many === '1' ? 'the skill level' : 'the ' + many + ' skill levels';
  return 'Nobody has this job title. It is deleted with ' + skills + ' it asks for. ' + UNDONE;
}

const inTheWay = (people: number) =>
  (people === 1 ? '1 person has' : people + ' people have') +
  ' this job title, deactivated people included. Change it on the page of each person first.';

function words({ name }: JobRole, now: JobDetail | null) {
  if (now && now.peopleCount > 0) {
    return { title: name + " can't be deleted yet", body: inTheWay(now.peopleCount) };
  }
  return { title: 'Delete ' + name + '?', body: now ? goes(now) : 'Checking who has it...' };
}

/** Someone was given it since it was read, so it is read again to say how many have it. */
async function remove(id: string): Promise<ApiResult<JobDetail | null>> {
  const answer = await deleteTitle(id);
  const isHeld = !answer.ok && answer.kind === 'conflict' && answer.paths?.includes('people');
  return isHeld ? jobPage(id) : answer;
}

function useDelete({ id }: JobRole) {
  const router = useRouter();
  const [open, show] = useState(false);
  // As it is on the server now: people and targets may have changed since the page was opened.
  const [now, know] = useState<JobDetail | null>(null);
  const { busy, error, run } = useChange();
  const ask = () => {
    know(null);
    show(true);
    void run(() => jobPage(id), know);
  };
  const confirm = () =>
    void run(
      () => remove(id),
      (left) => (left ? know(left) : router.push(TITLES)),
    );
  return { open, now, busy, error, ask, confirm, close: () => show(false) };
}

/** Where the focus goes as the window closes: to the menu it came from, or to the people. */
function useWayBack() {
  const toPeople = useRef(false);
  const target = useMemo(
    () => ({
      get current() {
        return toPeople.current ? document.getElementById(PEOPLE_ID) : null;
      },
    }),
    [],
  );
  const go = (people: boolean) => {
    toPeople.current = people;
  };
  return { target, go };
}

interface AnswersProps {
  /** What is known of the title, or null while it is read. */
  now: JobDetail | null;
  busy: boolean;
  leave: RefObject<HTMLButtonElement | null>;
  close: () => void;
  see: (now: JobDetail) => void;
  confirm: () => void;
}

/** No delete is offered until it is known that nobody has the title. */
function Answers({ now, busy, leave, close, see, confirm }: AnswersProps) {
  const isHeld = now !== null && now.peopleCount > 0;
  return (
    <>
      <Button ref={leave} variant="secondary" disabled={busy && !!now} onClick={close}>
        {isHeld ? 'Close' : 'Cancel'}
      </Button>
      {isHeld && <Button onClick={() => see(now)}>See the people</Button>}
      {now && !isHeld && (
        <Button variant="danger" loading={busy} onClick={confirm}>
          Delete
        </Button>
      )}
    </>
  );
}

interface DeleteJobProps {
  job: JobRole;
  /** Shows who has the title as it was just read. */
  found: (now: JobDetail) => void;
}

/** Deletes a title nobody has, after a question. While people have it, it only says so. */
export function DeleteJob({ job, found }: DeleteJobProps) {
  const { open, now, busy, error, ask, confirm, close } = useDelete(job);
  const { target, go } = useWayBack();
  const leave = useRef<HTMLButtonElement>(null);
  const { title, body } = words(job, now);
  const leaveTo = (people: boolean) => {
    go(people);
    close();
  };
  const see = (seen: JobDetail) => {
    found(seen);
    leaveTo(true);
  };
  const cancel = () => leaveTo(false);
  return (
    <>
      <Own>
        <Menu
          label={'More for ' + job.name}
          items={[{ id: 'delete', label: 'Delete', danger: true, onSelect: ask }]}
        />
      </Own>
      <Dialog
        open={open}
        role="alertdialog"
        phone="sheet"
        hideClose
        busy={busy && !!now}
        initialFocus={leave}
        returnFocus={target}
        title={title}
        description={error && !now ? undefined : body}
        onClose={cancel}
        actions={<Answers {...{ now, busy, leave, see, confirm }} close={cancel} />}
      >
        <ChangeError error={error} />
      </Dialog>
    </>
  );
}
