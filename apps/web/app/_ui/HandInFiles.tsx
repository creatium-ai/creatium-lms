'use client';

import type { HandInFile } from '@open-lms/contracts';
import { styled } from '@mui/material/styles';
import type { ReactNode } from 'react';
import { readableSize } from '../admin/(shell)/courses/_upload/amounts';

const List = styled('ul')(({ theme }) => ({
  ...theme.typography.body,
  display: 'grid',
  gap: theme.maker.space.xs,
  minWidth: 0,
  margin: 0,
  listStyle: 'none',
  // Twice, as a theme can give each list on a written page room at its start.
  '&&': { padding: 0 },
}));

const Row = styled('li')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  columnGap: theme.maker.space.sm,
  minWidth: 0,
  minHeight: 44,
  overflowWrap: 'anywhere',
  '& > a': { display: 'inline-flex', alignItems: 'center', minWidth: 0, minHeight: 44 },
  '& > span': { ...theme.typography.bodySm, color: theme.maker.text.secondary },
}));

interface HandInFilesProps {
  label: string;
  files: readonly HandInFile[] | undefined;
  hrefOf: (file: HandInFile) => string;
  /** What can be done with each. */
  action?: (file: HandInFile) => ReactNode;
}

/** The files beside someone's work, each opened apart from this page. */
export const HandInFiles = ({ label, files, hrefOf, action }: HandInFilesProps) =>
  files?.length ? (
    <List aria-label={label}>
      {files.map((file) => (
        <Row key={file.id}>
          <a href={hrefOf(file)} target="_blank" rel="noopener noreferrer">
            {file.name}
          </a>
          <span>{readableSize(file.size)}</span>
          {action?.(file)}
        </Row>
      ))}
    </List>
  ) : null;
