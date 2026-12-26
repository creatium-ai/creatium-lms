'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import * as S from './styles';

export interface FileProblemProps {
  title: string;
  text: string;
  /** Left out when another try with the same file cannot end differently. */
  again?: { label: string; onClick: () => void };
}

/** Why the last file was not used. Focus comes here, since what had it is gone. */
export function FileProblem({ title, text, again }: FileProblemProps): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <S.Panel role="alert">
      <S.Heading>
        <S.Title ref={heading} tabIndex={-1}>
          {title}
        </S.Title>
      </S.Heading>
      <Notice tone="warning">{text}</Notice>
      {again ? (
        <S.Buttons>
          <Button onClick={again.onClick}>{again.label}</Button>
        </S.Buttons>
      ) : null}
    </S.Panel>
  );
}

export interface FileColumn {
  name: string;
  about: string;
}

export interface FileNeedsProps {
  title: string;
  about: string;
  columns: readonly FileColumn[];
  example: { label: string; onClick: () => void };
}

const Column = ({ name, about }: FileColumn): JSX.Element => (
  <>
    <dt>{name}</dt>
    <dd>{about}</dd>
  </>
);

/** What has to be in the file, and one to start from. */
export const FileNeeds = ({ title, about, columns, example }: FileNeedsProps): JSX.Element => (
  <S.Panel role="region" aria-label={title}>
    <S.HeadingRow>
      <S.Heading>
        <S.Title>{title}</S.Title>
        <S.Soft>{about}</S.Soft>
      </S.Heading>
      <Button variant="secondary" onClick={example.onClick}>
        {example.label}
      </Button>
    </S.HeadingRow>
    <S.Columns>
      {columns.map((column) => (
        <Column key={column.name} {...column} />
      ))}
    </S.Columns>
  </S.Panel>
);
