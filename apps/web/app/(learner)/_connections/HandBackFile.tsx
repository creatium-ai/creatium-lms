'use client';

import { PageHeader } from '@open-lms/maker-ui';
import { useEffect, type JSX } from 'react';
import { PageStack } from '../../admin/_ui/parts';
import { tellAnswer, type CloudAnswer } from '../../_cloud-file/answer';

/** The window an author signed in with to pick a file: it tells the page that waits, and closes. */
export function HandBackFile({ state, code, fileId, refused }: CloudAnswer): JSX.Element {
  useEffect(() => {
    // The code is used once, and has no place in the history.
    window.history.replaceState(null, '', window.location.pathname);
    tellAnswer({ state, code, fileId, refused });
    window.close();
  }, [state, code, fileId, refused]);
  return (
    <PageStack>
      <PageHeader
        title="Back to your course"
        description="You can close this window. The LMS goes on in the one you came from."
      />
    </PageStack>
  );
}
