'use client';

import type { Reminders, ReminderSettings } from '@open-lms/contracts';
import { Checkbox } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Stack } from '../../_shared/provider-styles';
import { EmailsCard, UnreadableCard } from '../_course-emails/EmailsCard';
import { dayLabel, LEGENDS, MANAGERS, MANAGERS_NOTE, NOTE, TITLE } from './copy';
import { choicesOf, withDay, type DaysKey } from './days';
import * as S from './styles';
import { useReminders } from './useReminders';

interface DaysProps {
  of: DaysKey;
  settings: ReminderSettings;
  onChange: (settings: ReminderSettings) => void;
}

function Days({ of, settings, onChange }: DaysProps): JSX.Element {
  return (
    <S.DaysField>
      <S.Legend>{LEGENDS[of]}</S.Legend>
      <S.DayRow>
        {choicesOf(settings, of).map((choice) => (
          <Checkbox
            key={choice.day}
            label={dayLabel(choice.day)}
            checked={choice.isChosen}
            disabled={choice.isFixed}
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
      <Stack>
        <S.Days>
          <Days of="daysBefore" settings={shown} onChange={onChange} />
          <Days of="daysAfter" settings={shown} onChange={onChange} />
        </S.Days>
        <Checkbox
          label={MANAGERS}
          description={MANAGERS_NOTE}
          checked={shown.managers}
          onChange={(managers) => onChange({ ...shown, managers })}
        />
      </Stack>
    </EmailsCard>
  );
}

/** Who gets reminders and when. Null when that could not be read. */
export const RemindersCard = ({ current }: { current: Reminders | null }): JSX.Element =>
  current ? <Card current={current} /> : <UnreadableCard title={TITLE} />;
