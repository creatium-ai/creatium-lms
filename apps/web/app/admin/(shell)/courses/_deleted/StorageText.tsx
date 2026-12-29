import { DELETED_COURSES_COUNT } from '@open-lms/contracts';
import type { JSX } from 'react';
import { DELETED_COPY as C } from './copy';
import { DELETED_PATH } from './deleted-state';
import * as S from './styles';

/**
 * Why something was refused. When the storage is full, deleted courses may be what fills it, so the
 * sentence that says so has the way to them after it.
 */
export function StorageText({ children: text }: { children: string }): JSX.Element {
  const at = text.indexOf(DELETED_COURSES_COUNT);
  if (at === -1) {
    return <>{text}</>;
  }
  const end = at + DELETED_COURSES_COUNT.length;
  return (
    <>
      {text.slice(0, end)} <S.InMessage href={DELETED_PATH}>{C.seeDeleted}</S.InMessage>.
      {text.slice(end)}
    </>
  );
}
