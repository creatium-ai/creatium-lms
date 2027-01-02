'use client';

import { Button, Dialog, TextField } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import {
  useContext,
  useId,
  useRef,
  useState,
  type FormEvent,
  type JSX,
  type ReactNode,
} from 'react';
import {
  CodesContext,
  useHasCodes,
  type CodeAnswer,
  type JoinWithCode,
} from '../../_courses/join-code';
import { ENROLL } from '../../_courses/offers';
import { coursePath } from '../../_ui/routes';
import styles from './enroll.module.css';

const ASK = 'Join with a code';

/** The code was right, and the course is still not theirs. */
type Asked = Extract<CodeAnswer, 'requested' | 'waitlisted'>;

const ASKED: Readonly<Record<Asked, string>> = {
  requested: 'You asked to join. You get a notification when someone answers.',
  waitlisted: 'The course is full. You are on the waitlist and get the next free place.',
};

const PROBLEMS: Readonly<Record<Exclude<Extract<CodeAnswer, string>, Asked>, string | null>> = {
  wrong: 'This code does not open a course. Check it and try again.',
  too_many: 'Too many tries. Wait a few minutes.',
  failed: 'Couldn’t join. Try again.',
  // The page itself says what is wrong with the account.
  refused: null,
};

/** Joins once, however often it is pressed, and opens the course. */
function useJoin(join: JoinWithCode, courseId: string | undefined) {
  const router = useRouter();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  const submit = async (code: string): Promise<void> => {
    if (pending.current) {
      return;
    }
    if (code.trim() === '') {
      setProblem('Enter the code.');
      return;
    }
    pending.current = true;
    setBusy(true);
    setProblem(null);
    const answer = await join(code, courseId).catch(() => 'failed' as const);
    if (typeof answer === 'object') {
      router.push(coursePath(answer.courseId));
      return;
    }
    pending.current = false;
    setBusy(false);
    if (answer === 'requested' || answer === 'waitlisted') {
      setAsked(answer);
      return;
    }
    setProblem(PROBLEMS[answer]);
    if (answer === 'refused') {
      router.refresh();
    }
  };
  return { busy, problem, asked, submit, clear: () => setProblem(null) };
}

interface QuestionProps {
  join: JoinWithCode;
  /** The course that asks, or none: then any course the code opens. No title: it is not listed. */
  course?: { id: string; title?: string };
  onClose: () => void;
}

interface FieldProps {
  value: string;
  problem: string | null;
  onChange: (code: string) => void;
}

const CodeField = ({ value, problem, onChange }: FieldProps): JSX.Element => (
  <TextField
    label="Code"
    placeholder="ABCD 2345"
    autoCapitalize="characters"
    autoComplete="off"
    spellCheck={false}
    maxLength={32}
    value={value}
    error={problem ?? undefined}
    onChange={({ target }) => onChange(target.value)}
  />
);

type AskedProps = Omit<QuestionProps, 'join'> & { asked: Asked };

function AskedByCode({ asked, course, onClose }: AskedProps): JSX.Element {
  const router = useRouter();
  // The list then says that they asked. Reading it any sooner would take these words away.
  const close = (): void => {
    onClose();
    router.refresh();
  };
  return (
    <Dialog
      open
      size="sm"
      phone="sheet"
      title={asked === 'requested' ? 'Request sent' : 'You are on the waitlist'}
      description={course?.title}
      onClose={close}
      actions={<Button onClick={close}>Close</Button>}
    >
      <p role="status">{ASKED[asked]}</p>
    </Dialog>
  );
}

function CodeQuestion({ join, course, onClose }: QuestionProps): JSX.Element {
  const form = useId();
  const [code, setCode] = useState('');
  const { busy, problem, asked, submit, clear } = useJoin(join, course?.id);
  const onSubmit = (event: FormEvent): void => {
    event.preventDefault();
    void submit(code);
  };
  const onType = (typed: string): void => {
    clear();
    setCode(typed);
  };
  return asked ? (
    <AskedByCode asked={asked} course={course} onClose={onClose} />
  ) : (
    <Dialog
      open
      size="sm"
      phone="sheet"
      title={ASK}
      description={course?.title}
      busy={busy}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={form} loading={busy} busyLabel="Joining…">
            Join
          </Button>
        </>
      }
    >
      <form id={form} noValidate onSubmit={onSubmit}>
        <CodeField value={code} problem={problem} onChange={onType} />
      </form>
    </Dialog>
  );
}

interface AskProps extends Pick<QuestionProps, 'course'> {
  className?: string;
  label: string;
}

/** The button, and the question it opens. */
function AskForCode({ course, className, label }: AskProps): JSX.Element | null {
  const codes = useContext(CodesContext);
  const [open, setOpen] = useState(false);
  return codes === null ? null : (
    <>
      <button
        type="button"
        {...(course && { [ENROLL]: true })}
        className={className}
        aria-label={course?.title && `${label}: ${course.title}`}
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
      {open ? (
        <CodeQuestion join={codes.join} course={course} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** In place of "Enroll", on a course that asks for its code. */
export const JoinCourse = ({ course, className }: Omit<AskProps, 'label'>): JSX.Element => (
  <AskForCode course={course} className={className} label={ASK} />
);

/** Finds a course by its code, also one that is not listed. Only where the company has any. */
export const HaveCode = ({ className }: Pick<AskProps, 'className'>): JSX.Element | null =>
  useHasCodes() ? <AskForCode className={className} label="I have a code" /> : null;

interface HeadProps {
  title: ReactNode;
  className?: string;
  button?: string;
}

/** The title of the page with all courses. */
export function CoursesTitle({ title, className, button }: HeadProps): JSX.Element {
  const heading = <h1 className={className}>{title}</h1>;
  return useHasCodes() ? (
    <div className={styles.head}>
      {heading}
      <HaveCode className={button} />
    </div>
  ) : (
    heading
  );
}
