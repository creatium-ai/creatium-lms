'use client';

import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Menu, MoreIcon, type MenuEntry } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { COPY_COURSE, START_AGAIN } from '../_copy/copy';
import { DOWNLOAD_COPY } from '../_copy/course-file';
import { PUBLISH_COPY } from '../_copy/courses';
import { DELETE_COPY } from '../_copy/delete';
import { CHANGE_COPY } from '../_tool/change-copy';
import { More } from './hero-styles';

interface CourseMenuProps {
  title: string;
  busy: boolean;
  manage: boolean;
  onCopy: () => void;
  onStartAgain?: () => void;
  onDownload?: () => void;
  onChangeTool?: () => void;
  onUnpublish?: () => void;
  onAudit?: () => void;
  onDelete: () => void;
}

function itemsOf(props: CourseMenuProps): MenuEntry[] {
  const { manage, onCopy, onStartAgain, onDownload, onChangeTool } = props;
  const { onUnpublish, onAudit, onDelete } = props;
  const items: MenuEntry[] = [];
  if (manage) {
    items.push({ id: 'copy', label: COPY_COURSE.action, onSelect: onCopy });
    if (onStartAgain) {
      items.push({ id: 'again', label: START_AGAIN.action, onSelect: onStartAgain });
    }
    if (onDownload) {
      items.push({ id: 'download', label: DOWNLOAD_COPY.action, onSelect: onDownload });
    }
    if (onChangeTool) {
      items.push({ id: 'tool', label: CHANGE_COPY.action, onSelect: onChangeTool });
    }
    if (onUnpublish) {
      items.push({ id: 'unpublish', label: PUBLISH_COPY.unpublish, onSelect: onUnpublish });
    }
  }
  if (onAudit) {
    items.push({ id: 'audit', label: 'Audit log', onSelect: onAudit });
  }
  if (manage) {
    items.push(
      { kind: 'divider', id: 'divider' },
      { id: 'delete', label: DELETE_COPY.action, danger: true, onSelect: onDelete },
    );
  }
  return items;
}

export function CourseMenu(props: CourseMenuProps): JSX.Element | null {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down('md'));
  const items = itemsOf(props);
  const label = `More: ${props.title}`;
  return items.length === 0 ? null : (
    <Menu
      label={label}
      items={items}
      placement={phone ? 'bottom-end' : 'bottom-start'}
      distance={theme.maker.space.xs}
      renderTrigger={(trigger) => (
        <More
          {...trigger}
          aria-label={label}
          variant="secondary"
          size="md"
          loading={props.busy}
          onKeyDown={props.busy ? undefined : trigger.onKeyDown}
        >
          <MoreIcon size={theme.maker.iconSize.lg} strokeWidth={2.6} />
        </More>
      )}
    />
  );
}
