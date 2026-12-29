'use client';

import { BookIcon, ClockIcon, RefreshIcon } from '@open-lms/maker-ui';
import s from './preview.module.css';

function Lesson({
  day,
  title,
  started = false,
}: {
  day: string;
  title: string;
  started?: boolean;
}) {
  return (
    <div>
      {day}
      <div className={s.lesson}>
        <BookIcon />
        <div>
          <span className={s.title}>{title}</span>
          {started ? 'In progress' : 'Not started'}
        </div>
        <span className={s.reminder}>
          <ClockIcon />
          {started ? <span className={s.resume}>Continue</span> : 'Remind me'}
        </span>
      </div>
    </div>
  );
}

export function Preview({ name }: { name: string | null }) {
  return (
    <div className={s.preview} aria-hidden="true" inert>
      <div className={s.heading}>
        <div>
          <strong>Today and next</strong>
          {name}
        </div>
        <RefreshIcon />
      </div>
      <Lesson day="Overdue" title="Code of conduct" />
      <Lesson day="Today" title="Lifting safely" />
      <Lesson day="Tomorrow" title="Fire safety basics" started />
    </div>
  );
}
