import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { VisuallyHidden } from '../_ui/parts';
import { foundText, KIND_NAMES, nothingFor, SEARCH_COPY as C } from './copy';
import * as S from './styles';
import { optionId, type OptionGroup } from './useChoice';

interface GroupProps {
  group: OptionGroup;
  list: string;
  at: number;
  onOpen: () => void;
}

function Group({ group, list, at, onOpen }: GroupProps): JSX.Element {
  const name = `${list}-${group.kind}`;
  return (
    <div role="group" aria-labelledby={name}>
      <S.GroupName id={name}>{KIND_NAMES[group.kind]}</S.GroupName>
      {group.options.map((option) => (
        <S.Option
          key={option.id}
          id={optionId(list, option.at)}
          role="option"
          aria-selected={option.at === at}
          tabIndex={-1}
          href={option.href}
          onNavigate={onOpen}
        >
          <span>{option.title}</span>
          {option.note ? <small>{option.note}</small> : null}
        </S.Option>
      ))}
    </div>
  );
}

export interface ResultsProps {
  list: string;
  groups: readonly OptionGroup[];
  count: number;
  at: number;
  /** What they were found for; empty before anything was. */
  text: string;
  failed: boolean;
  isSearching: boolean;
  onOpen: () => void;
  onAgain: () => void;
}

/** What was found, by kind. The last answer stays until the next one comes. */
export function Results(props: ResultsProps): JSX.Element {
  const { list, groups, count, at, text, failed, isSearching, onOpen, onAgain } = props;
  const isNothing = text !== '' && count === 0 && !failed && !isSearching;
  return (
    <S.Found>
      <VisuallyHidden role="status">
        {text === '' || isSearching ? '' : foundText(count)}
      </VisuallyHidden>
      {failed ? (
        <Notice
          tone="warning"
          role="alert"
          action={
            <Button variant="secondary" size="sm" onClick={onAgain}>
              {C.again}
            </Button>
          }
        >
          {C.failed}
        </Notice>
      ) : null}
      {count > 0 ? (
        <S.List role="listbox" id={list} aria-label={C.results} aria-busy={isSearching}>
          {groups.map((group) => (
            <Group key={group.kind} {...{ group, list, at, onOpen }} />
          ))}
        </S.List>
      ) : null}
      {isNothing ? <S.Nothing>{nothingFor(text)}</S.Nothing> : null}
    </S.Found>
  );
}
