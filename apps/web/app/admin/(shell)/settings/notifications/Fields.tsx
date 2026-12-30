import { Button, ClockIcon, UsersIcon, Select, TextArea, TextField } from '@open-lms/maker-ui';
import { AudiencePicker } from '../../courses/_assigned/AudiencePicker';
import { CoursePicker } from '../../courses/_assigned/CoursePicker';
import { choose, countPeople } from './copy';
import { GroupPicker } from './GroupPicker';
import { course, everyone, team, people, group, type Fields } from './draft';
import * as S from './styles';

const size = 'lg';

function remaining(value: string, max: number) {
  const left = max - value.length;
  if (left > max / 10) {
    return undefined;
  }
  return (
    <span role="status">
      {left} {left === 1 ? 'character' : 'characters'} left
    </span>
  );
}

export function Words({ draft, set, disabled }: Fields) {
  const { title, message } = draft;
  return (
    <>
      <TextField
        label="Title"
        size={size}
        autoFocus
        required
        disabled={disabled}
        maxLength={80}
        value={title}
        hint={remaining(title, 80)}
        onChange={(event) => set({ title: event.target.value })}
      />
      <TextArea
        label="Message"
        rows={3}
        required
        disabled={disabled}
        resize="none"
        maxLength={300}
        value={message}
        hint={remaining(message, 300)}
        onChange={(event) => set({ message: event.target.value })}
      />
    </>
  );
}

const audiences = [
  { value: everyone, label: 'Everyone' },
  { value: team, label: 'A team' },
  { value: course, label: 'People on a course' },
  { value: people, label: choose },
  { value: group, label: 'A saved group' },
];
const later = 'later';
const times = [
  { value: 'now', label: 'Now' },
  { value: later, label: 'Schedule' },
];

type WithPicker = Fields & { pick: () => void };
export const editPeople = 'edit-notification-people';
function Target({ draft, set, disabled, pick }: WithPicker) {
  if (draft.kind === people) {
    return (
      <Button id={editPeople} type="button" variant="secondary" disabled={disabled} onClick={pick}>
        {draft.people.length ? countPeople(draft.people.length) : choose}
      </Button>
    );
  }
  if (draft.kind === group) {
    return <GroupPicker {...{ draft, set, disabled }} />;
  }
  if (draft.kind === team) {
    return (
      <AudiencePicker
        teamsOnly
        disabled={disabled}
        picked={draft.team}
        onPick={(picked) => set({ team: picked })}
      />
    );
  }
  return draft.kind === course ? (
    <CoursePicker
      label="Course"
      distinguishTitles
      disabled={disabled}
      picked={draft.course}
      onPick={(picked) => set({ course: picked })}
    />
  ) : null;
}

export function Choices(fields: WithPicker) {
  const { draft, set, disabled } = fields;
  return (
    <>
      <Options {...fields} />
      <Target {...fields} />
      {draft.later && (
        <TextField
          label="Date and time"
          type="datetime-local"
          required
          value={draft.local}
          disabled={disabled}
          onChange={(event) => set({ local: event.target.value })}
          hint={`Your time zone (${Intl.DateTimeFormat().resolvedOptions().timeZone}). Up to 90 days ahead.`}
        />
      )}
      {draft.linking && (
        <CoursePicker
          label="Linked course"
          distinguishTitles
          disabled={disabled}
          picked={draft.link}
          onPick={(link) => set({ link })}
        />
      )}
      <Footer {...fields} />
    </>
  );
}

function Options({ draft, set, disabled, pick }: WithPicker) {
  function select(value: string) {
    const kind = audiences.find((option) => option.value === value)?.value ?? everyone;
    if (kind === group && draft.kind !== group) {
      return set({ kind, group: null, pendingGroupId: draft.group?.id ?? draft.pendingGroupId });
    }
    set({ kind: kind as Fields['draft']['kind'] });
    if (kind === people) {
      pick();
    }
  }
  return (
    <S.Pair>
      <S.WithIcon>
        <Select
          label="Send to"
          id="send-to"
          size={size}
          options={audiences}
          value={draft.kind}
          disabled={disabled}
          onChange={select}
        />
        <UsersIcon size={18} />
      </S.WithIcon>
      <S.WithIcon>
        <Select
          label="When"
          size={size}
          options={times}
          value={draft.later ? later : 'now'}
          disabled={disabled}
          onChange={(value) => set({ later: value === later })}
        />
        <ClockIcon size={18} />
      </S.WithIcon>
    </S.Pair>
  );
}
function Footer({ draft, set, disabled }: Fields) {
  return (
    <S.Buttons>
      <Button
        type="button"
        variant="tertiary"
        edge="start"
        disabled={disabled}
        onClick={() => set({ linking: !draft.linking, link: null })}
      >
        {draft.linking ? 'Remove link' : 'Link a course'}
      </Button>
      <Button type="submit" disabled={disabled || (draft.kind === group && !draft.group)}>
        {draft.later ? 'Schedule' : 'Send'}
      </Button>
    </S.Buttons>
  );
}
