'use client';

import type { MailSettings } from '@open-lms/contracts';
import { useFreshAfterLeaving } from '../../../../../_ui/useFreshAfterLeaving';
import { useMailForm, type MailForm } from './useMailForm';

/**
 * The form on its own page. Setup uses the form without this: leaving a step there does not leave
 * the page, and reading it again while the LMS is down would take the other steps away.
 */
export function usePageMailForm(initial: MailSettings): MailForm {
  const form = useMailForm(initial);
  const leaveStale = useFreshAfterLeaving();
  const run: MailForm['run'] = async (what) => {
    const said = await form.run(what);
    if (said?.kind === 'unreachable') {
      leaveStale();
    }
    return said;
  };
  return { ...form, run };
}
