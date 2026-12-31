'use client';

import type { OwnValue } from '@open-lms/contracts';
import { useId, type JSX, type ReactNode } from 'react';
import * as L from './layout';
import type { OwnFieldsView } from './load-own-fields';
import { ownFacts } from './own-facts';
import * as S from './styles';

const TITLE = 'Details';
const PROBLEM = 'The details could not be loaded. Reload to try again.';
/** How many empty fields are named before the rest are counted. */
const NAMED = 3;

function emptyText(names: readonly string[]): string {
  const more = names.length - NAMED;
  const named = names.slice(0, NAMED).join(', ');
  return `Empty: ${named}${more > 0 ? ` and ${more} more` : ''}`;
}

function Block({ children }: { children: ReactNode }): JSX.Element {
  const title = useId();
  return (
    <L.SideBlock aria-labelledby={title}>
      <L.SideTitle id={title}>{TITLE}</L.SideTitle>
      {children}
    </L.SideBlock>
  );
}

export interface OwnFieldsSectionProps {
  view: OwnFieldsView;
  values: readonly OwnValue[];
  /** Whether the viewer can fill in what is empty. Nobody else is told of it. */
  canEdit: boolean;
}

/** What a person has in the company's own fields. */
export function OwnFieldsSection(props: OwnFieldsSectionProps): JSX.Element | null {
  const { view, values, canEdit } = props;
  if (view.kind === 'problem') {
    return (
      <Block>
        <S.Small role="status">{PROBLEM}</S.Small>
      </Block>
    );
  }
  const { filled, empty } = ownFacts(view.fields, values);
  const saysEmpty = canEdit && empty.length > 0;
  if (filled.length === 0 && !saysEmpty) {
    return null;
  }
  return (
    <Block>
      {filled.length > 0 ? (
        <S.OwnFacts>
          {filled.map(({ id, name, text }) => (
            <div key={id}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </S.OwnFacts>
      ) : null}
      {saysEmpty ? <S.Small>{emptyText(empty)}</S.Small> : null}
    </Block>
  );
}
