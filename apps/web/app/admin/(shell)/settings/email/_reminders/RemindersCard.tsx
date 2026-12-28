'use client';

import type { Reminders, ReminderSettings } from '@open-lms/contracts';
import type { JSX } from 'react';
import { EmailsCard, UnreadableCard } from '../_course-emails/EmailsCard';
import { dayLabel, LEGENDS, NOTE, TITLE } from './copy';
import { choicesOf, withDay, type DaysKey } from './days';
import { ReminderPreview } from './ReminderPreview';
import * as S from './styles';
import { useReminders } from './useReminders';

interface DaysProps {
  of: DaysKey;
  settings: ReminderSettings;
  /** Every change is refused while no email can go out, but for turning them off. */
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
      </S.Days>
      <ReminderPreview />
    </EmailsCard>
  );
}

/** Whether and when learners are reminded of a due date. Null when that could not be read. */
export const RemindersCard = ({ current }: { current: Reminders | null }): JSX.Element =>
  current ? <Card current={current} /> : <UnreadableCard title={TITLE} />;
