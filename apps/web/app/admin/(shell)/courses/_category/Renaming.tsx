'use client';

import { Notice } from '@open-lms/maker-ui';
import { useEffect, type JSX } from 'react';
import { useBroughtIntoView } from '../../../_ui/BroughtIntoView';
import type { SectionMessage } from '../_course/section-parts';
import { RenameCategoryDialog } from './RenameCategoryDialog';
import * as S from './styles';
import type { Renaming as State } from './useRenaming';

/** The heading that was renamed leaves the page with its button, so focus comes here. */
function Said({ said }: { said: SectionMessage }): JSX.Element {
  const place = useBroughtIntoView<HTMLDivElement>(said);
  useEffect(() => place.current?.focus({ preventScroll: true }), [said, place]);
  return (
    <S.Said ref={place} tabIndex={-1} data-brought-into-view>
      <Notice tone={said.ok ? 'info' : 'warning'} role={said.ok ? 'status' : 'alert'}>
        {said.text}
      </Notice>
    </S.Said>
  );
}

/** The question for another name while it is open, then what came of it. */
export function Renaming({ renaming }: { renaming: State }): JSX.Element {
  const { asked, said, close, end, lose } = renaming;
  return (
    <>
      {said ? <Said said={said} /> : null}
      {asked === null ? null : (
        <RenameCategoryDialog
          category={asked}
          onLost={(to, merge) => lose({ from: asked, to, merge })}
          onEnd={(how) => end(asked, how)}
          onClose={close}
        />
      )}
    </>
  );
}
