'use client';

import { hasPackage, type PageDoc } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useCallback, useEffect, useState, type JSX } from 'react';
import { isTransient } from '../_client/learner-api';
import { useCalls } from './calls';
import { PackagePlayer } from './PackagePlayer';
import { NotOpen } from './NotOpen';
import { Written } from './PagePlayer';
import type { PlayerProps } from './players';
import type { LivePlayable } from './use-course';

/** The words. Reading them starts nothing: a package starts only where the learner presses it. */
function useWordsAround({ at, fail, refresh }: LivePlayable, hasPage: boolean) {
  const { readItemPage } = useCalls();
  const [doc, setDoc] = useState<PageDoc | null>(null);
  const [status, setStatus] = useState<'opening' | 'failed' | 'outage'>('opening');
  const again = useCallback(async () => {
    setStatus('opening');
    const result = await readItemPage(at);
    if (result.ok) {
      setDoc((current) => current ?? result.data.page);
    } else if (result.failure.code === 'not_found' && result.failure.status === 404) {
      // The page, course access, or lesson order may have changed since the outline was read.
      await refresh();
      setStatus('failed');
    } else if (isTransient(result.failure)) {
      setStatus('outage');
    } else {
      fail(result.failure);
    }
  }, [readItemPage, at, fail, refresh]);
  useEffect(() => {
    // A different package position would remount the live frame and discard its state.
    if (hasPage && doc === null) {
      void again();
    }
  }, [again, doc, hasPage]);
  return { doc, status, again: () => void again() };
}

/** Always with its package: where the page does not say its place, it comes after the words. */
const withPlace = (doc: PageDoc): PageDoc =>
  hasPackage(doc) ? doc : { ...doc, content: [...doc.content, { type: 'package' }] };

interface AwaitingWordsProps {
  words: ReturnType<typeof useWordsAround>;
  player: PlayerProps;
  pinned: boolean;
  pinPackage: () => void;
}

function WordsStatus({
  status,
  again,
  alongsidePlayer,
}: Pick<AwaitingWordsProps['words'], 'status' | 'again'> & {
  alongsidePlayer: boolean;
}): JSX.Element {
  if (!alongsidePlayer) {
    return <NotOpen what="page" failed={status !== 'opening'} again={again} />;
  }
  return (
    <Notice
      tone="warning"
      action={
        <Button variant="secondary" loading={status === 'opening'} onClick={again}>
          Try again
        </Button>
      }
    >
      <span role="status">Lesson notes could not be loaded.</span>
    </Notice>
  );
}

function PackageNotes({
  words,
  player,
  showPackage,
}: Pick<AwaitingWordsProps, 'words' | 'player'> & { showPackage: boolean }): JSX.Element | null {
  const { doc, status, again } = words;
  if (doc !== null) {
    return <Written live={player.live} doc={doc} />;
  }
  return player.hasPage ? (
    <WordsStatus
      status={status}
      again={again}
      alongsidePlayer={showPackage && status !== 'failed'}
    />
  ) : null;
}

/** Keep the package still once it starts before the surrounding words are available. */
function AwaitingWords({ words, player, pinned, pinPackage }: AwaitingWordsProps): JSX.Element {
  const { startWithoutPage } = useCalls();
  const { doc, status } = words;
  const showPackage = pinned || (startWithoutPage === true && status === 'outage');
  const notes = <PackageNotes words={words} player={player} showPackage={showPackage} />;
  return (
    <>
      {!pinned && notes}
      {showPackage ? (
        <PackagePlayer
          {...player}
          inPage
          canBegin={doc !== null || !player.hasPage || status === 'outage'}
          onBegin={pinPackage}
        />
      ) : null}
      {pinned && notes}
    </>
  );
}

/** A lesson with words around a package. It is done when the package says so. */
export function PackedPage(props: PlayerProps): JSX.Element {
  const { live, hasPage = true } = props;
  const [withoutWords, setWithoutWords] = useState(false);
  const [startedDuringOutage, setStartedDuringOutage] = useState(false);
  const words = useWordsAround(live, hasPage && !withoutWords);
  const { doc } = words;
  if (!withoutWords && !hasPage && doc === null && !startedDuringOutage) {
    setWithoutWords(true);
  }
  if (withoutWords) {
    return <PackagePlayer {...props} />;
  }
  if (doc !== null && !startedDuringOutage) {
    return (
      <Written live={live} doc={withPlace(doc)} packaged={<PackagePlayer {...props} inPage />} />
    );
  }
  return (
    <AwaitingWords
      words={words}
      player={{ ...props, hasPage }}
      pinned={startedDuringOutage}
      pinPackage={() => setStartedDuringOutage(true)}
    />
  );
}
