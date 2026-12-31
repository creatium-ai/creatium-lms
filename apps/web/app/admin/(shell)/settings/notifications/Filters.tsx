import type { NotificationPeopleQuery } from '@open-lms/contracts';
import {
  RemoteSearchSelect,
  SearchField,
  Select,
  type RemotePageRequest,
  type RemotePage,
} from '@open-lms/maker-ui';
import { useAudiencePages } from '../../courses/_assigned/useAudiencePages';
import { useCoursePages } from '../../courses/_assigned/useCoursePages';
import { Toolbar } from './screen-styles';

export type Filter = Omit<NotificationPeopleQuery, 'limit' | 'cursor' | 'matches'>;
type Props = { value: Filter; change: (value: Filter) => void };
const search = 'Search people';
const progress = 'Progress';
const all = 'all';
const options = [
  { value: all, label: progress },
  { value: 'not_started', label: 'Not started' },
  { value: 'started', label: 'Started' },
  { value: 'finished', label: 'Finished' },
] as const;

function choices(label: string, load: (request: RemotePageRequest) => Promise<RemotePage>) {
  return async (request: RemotePageRequest) => {
    const page = await load(request);
    // While somebody types, Enter picks the first match, and that is never "all".
    const first = request.page === 1 && !request.query.trim();
    const reset = { value: all, label: 'All ' + label };
    return first ? { ...page, options: [reset, ...page.options] } : page;
  };
}

function Pickers({ value, change }: Props) {
  const teams = useAudiencePages({ teamsOnly: true });
  const courses = useCoursePages(undefined, true);
  const { teamId, courseId } = value;

  return (
    <>
      <RemoteSearchSelect
        aria-label="Team"
        placeholder="Team"
        searchLabel="Search teams"
        value={teamId ?? null}
        valueLabel={teamId ? teams.found(teamId)?.name : undefined}
        loadPage={choices('teams', teams.loadPage)}
        onChange={(id) => change({ teamId: teams.found(id)?.id })}
      />
      <RemoteSearchSelect
        aria-label="Course"
        placeholder="Course"
        searchLabel="Search courses"
        value={courseId ?? null}
        valueLabel={courseId ? courses.found(courseId)?.title : undefined}
        loadPage={choices('courses', courses.loadPage)}
        onChange={(id) => change({ courseId: courses.found(id)?.id, progress: undefined })}
      />
    </>
  );
}
export function Filters({ value, change }: Props) {
  const stage = options.find((o) => o.value === value.progress);
  return (
    <Toolbar>
      <SearchField
        autoFocus
        aria-label={search}
        placeholder={search}
        size="md"
        maxLength={200}
        onChange={(search) => change({ search })}
      />
      <Pickers value={value} change={change} />
      <Select
        aria-label={progress}
        placeholder={progress}
        disabled={!value.courseId}
        value={stage?.value ?? null}
        options={options}
        onChange={(id) =>
          change({
            progress: options.find((o) => o.value === id && id !== all)
              ?.value as Filter['progress'],
          })
        }
      />
    </Toolbar>
  );
}
