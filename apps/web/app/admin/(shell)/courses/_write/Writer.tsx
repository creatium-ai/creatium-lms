'use client';

import { Button, Dialog } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { markOld, timesClosed, useOldPage } from '../../../../_update/old-page';
import { lateScreen } from './late-screen';
import { loadScreen } from './load-screen';
import type { PageWriterProps } from './PageWriter';
import { WRITER_COPY as C } from './write-copy';

const useScreen = lateScreen<PageWriterProps>(() => loadScreen());

interface NotOpenedProps {
  failedAt: number;
  onAgain: () => void;
  onClose: PageWriterProps['onClose'];
}

function NotOpened({ failedAt, onAgain, onClose }: NotOpenedProps) {
  const { isOld } = useOldPage();
  const isTold = useRef(false);
  // Trying again would not help. The notice says why, also when an earlier step had opened it.
  useEffect(() => {
    if (isOld && !isTold.current) {
      isTold.current = true;
      if (failedAt === timesClosed()) {
        markOld();
      }
      void onClose();
    }
  }, [failedAt, isOld, onClose]);
  return (
    <Dialog
      open={!isOld}
      size="sm"
      phone="sheet"
      title={C.title}
      description={C.body}
      onClose={() => void onClose()}
      closeLabel={C.back}
      actions={<Button onClick={onAgain}>{C.again}</Button>}
    />
  );
}

export function Writer(props: PageWriterProps): JSX.Element | null {
  const { screen: Screen, failedAt, load } = useScreen();
  if (Screen !== null) {
    return <Screen {...props} />;
  }
  return failedAt === null ? null : (
    <NotOpened failedAt={failedAt} onAgain={() => void load()} onClose={props.onClose} />
  );
}
