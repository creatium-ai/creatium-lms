'use client';

import type { CourseBackupSettings } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { ListProblem } from '../../../../_list/problem';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import type { ShellEntry } from '../../../../_ui/shell-model';
import * as C from '../_copy';
import { FileList, type FilesView } from './FileList';
import { ChangeQuestion, ChangeSaid } from './ChangeParts';
import { SettingsCard } from './SettingsCard';
import { useFileChanges } from './useFileChanges';

export interface CourseFilesScreenProps {
  entry: ShellEntry;
  settings: CourseBackupSettings | ListProblem;
  view: FilesView;
  refusedSearch: boolean;
  /** Why the browser got this page in place of a file. */
  notDownloaded: string | null;
  /** The content of a course is for who manages courses. */
  mayTake: boolean;
}

/** Settings > Course backups: the files the LMS makes by itself, and how often. */
export function CourseFilesScreen(props: CourseFilesScreenProps): JSX.Element {
  const { entry, settings, view, refusedSearch, notDownloaded, mayTake } = props;
  const changes = useFileChanges();
  if ('kind' in settings) {
    return (
      <SettingsStack>
        <SettingsPageTop entry={entry} />
        <ProblemCard rows={C.LIST.rows} clearHref={entry.path} problem={settings} />
      </SettingsStack>
    );
  }
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} fact={C.FACT} />
      {notDownloaded === null ? null : (
        <Notice tone="warning" role="alert">
          {C.notDownloaded(notDownloaded)}
        </Notice>
      )}
      {changes.said ? <ChangeSaid said={changes.said} view={view} /> : null}
      <SettingsCard settings={settings} />
      <FileList
        view={view}
        refusedSearch={refusedSearch}
        onRestore={mayTake ? changes.ask('restore') : undefined}
        onDelete={changes.ask('delete')}
      />
      <ChangeQuestion {...changes} />
    </SettingsStack>
  );
}
