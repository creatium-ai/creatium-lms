'use client';

import { Button, Dialog, WINDOW_HEIGHT } from '@open-lms/maker-ui';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { reloadPage } from '../_lms/leave';
import { watchOwnCalls } from '../_lms/page-lms';
import { UPDATE_COPY as C } from './copy';
import { closeNotice, isPageOld, useOldPage } from './old-page';
import { Bar } from './OldPage.styles';
import { watchFiles } from './watch';

/**
 * Reading an old page again would load all of it anew, and what is typed there would be gone. Some
 * screens do so by themselves after a change. Nothing happens then: the bar offers the reload, and the
 * change itself may have worked, so there is nothing to say of it.
 */
function useKeptRouter() {
  const router = useContext(AppRouterContext);
  return useMemo(
    () =>
      router && {
        ...router,
        refresh: () => (isPageOld() ? undefined : router.refresh()),
      },
    [router],
  );
}

const ROOM = '--maker-window-top';
const SHELL = '--maker-shell-height';

/** Tells what stays at the top of the window how much of it the bar takes (`WINDOW_TOP`). */
function useRoom(isShown: boolean) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const { current } = bar;
    if (!isShown || current === null) {
      return undefined;
    }
    const { style } = document.documentElement;
    const measure = (): void => {
      style.setProperty(ROOM, `${current.offsetHeight}px`);
      style.setProperty(SHELL, WINDOW_HEIGHT);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      style.removeProperty(ROOM);
      style.removeProperty(SHELL);
    };
  }, [isShown]);
  return bar;
}

function Notice() {
  const { isAsked, isTold } = useOldPage();
  const bar = useRoom(isTold);
  return (
    <>
      <Bar ref={bar} data-shown={isTold || undefined}>
        <span role="status">{isTold ? C.bar : ''}</span>
        {isTold ? (
          <Button size="sm" variant="secondary" onClick={reloadPage}>
            {C.reload}
          </Button>
        ) : null}
      </Bar>
      <Dialog
        open={isAsked}
        size="sm"
        phone="sheet"
        title={C.title}
        description={C.body}
        onClose={closeNotice}
        actions={
          <>
            <Button variant="secondary" onClick={closeNotice}>
              {C.close}
            </Button>
            <Button onClick={reloadPage}>{C.reload}</Button>
          </>
        }
      />
    </>
  );
}

/** Says it, once for the whole page, when the page is from before an update of the LMS. */
export function OldPage({ children }: { children: ReactNode }) {
  const router = useKeptRouter();
  useEffect(() => {
    watchOwnCalls();
    return watchFiles();
  }, []);
  return (
    <AppRouterContext value={router}>
      <Notice />
      {children}
    </AppRouterContext>
  );
}
