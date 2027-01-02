'use client';

import type { Reminders, ReminderSettings } from '@open-lms/contracts';
import { Checkbox } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { EmailsCard, UnreadableCard } from '../_course-emails/EmailsCard';
import { dayLabel, LEGENDS, NOTE, TITLE, WEEKLY, WEEKLY_EMAILS } from './copy';
import { choicesOf, withDay, type DaysKey } from './days';
import { ReminderPreview } from './ReminderPreview';
import * as S from './styles';
import { useReminders } from './useReminders';

interface DaysProps {
  of: DaysKey;
  settings: ReminderSettings;
  /** Days cannot change while the LMS cannot send email. */
  isRefused: boolean;
  onChange: (settings: ReminderSettings) => void;
}

function Days({ of, settings, isRefused, onChange }: DaysProps): JSX.Element {
  return (
    <S.DaysField>
      <S.Legend>{LEGENDS[of]}</S.Legend>
      <S.DayRow>
        {choicesOf(settings, of).map((choice) => (
          <S.Day
            key={choice.day}
            label={dayLabel(choice.day)}
            checked={choice.isChosen}
            disabled={isRefused || choice.isFixed}
            onChange={() => onChange(withDay(settings, of, choice))}
          />
        ))}
      </S.DayRow>
    </S.DaysField>
  );
}

type WeeklyProps = Omit<DaysProps, 'of'>;

/** Each can be stopped while the LMS cannot send email, and not started. */
function Weekly({ settings, isRefused, onChange }: WeeklyProps): JSX.Element {
  return (
    <S.DaysField>
      <S.Legend>{WEEKLY}</S.Legend>
      {WEEKLY_EMAILS.map(({ key, label, note }) => (
        <Checkbox
          key={key}
          label={label}
          description={note}
          checked={settings[key]}
          disabled={isRefused && !settings[key]}
          onChange={(isOn) => onChange({ ...settings, [key]: isOn })}
        />
      ))}
    </S.DaysField>
  );
}

function Card({ current }: { current: Reminders }): JSX.Element {
  const { shown, isUnknown, failure, change } = useReminders(current);
  const onChange = (settings: ReminderSettings) => void change(settings);
  const days = { settings: shown, isRefused: current.problem !== null, onChange };
  return (
    <EmailsCard
      title={TITLE}
      note={NOTE}
      current={current}
      isOn={shown.enabled}
      isUnknown={isUnknown}
      onTurn={(enabled) => onChange({ ...shown, enabled })}
      failure={failure}
    >
      <S.Days>
        <Days of="daysBefore" {...days} />
        <Days of="daysAfter" {...days} />
        <Weekly {...days} />
      </S.Days>
      <ReminderPreview />
    </EmailsCard>
  );
}

/** Who gets reminders and when. Null when that could not be read. */
export const RemindersCard = ({ current }: { current: Reminders | null }): JSX.Element =>
  current ? <Card current={current} /> : <UnreadableCard title={TITLE} />;
