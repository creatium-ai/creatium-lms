'use client';

import { Notice } from '@open-lms/maker-ui';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { SHOWN_ADMIN } from '../../../../_api/one-admin';
import type { TakeQuestion } from '../../people/_copy/take-role';
import type { PersonAction } from '../../people/_person/rules';
import { reviewAdminAction } from '../_actions/actions';
import { RemoveButton } from './RemoveButton';

const AdminReviewPage = createContext<{ current: symbol | null } | null>(null);

export function AdminReviewScope({ children }: { children: ReactNode }) {
  const owner = useRef<symbol | null>(null);
  return <AdminReviewPage value={owner}>{children}</AdminReviewPage>;
}

const PROBLEM = {
  blocked: 'You can no longer remove the Admin role from this person.',
  gone: 'This Admin holder is no longer available. Reload the page to see who holds the role.',
  unavailable: 'Admin removal is unavailable until the grants can be reviewed.',
};

interface Props {
  targetId: string;
  viewerId: string;
  label: string;
  question: TakeQuestion;
  loading: boolean;
  disabled: boolean;
  remove: (action: PersonAction) => Promise<void>;
}

function useAdminQuestion(props: Pick<Props, 'targetId' | 'viewerId' | 'remove'>) {
  const { targetId, viewerId, remove } = props;
  const page = useContext(AdminReviewPage);
  const [problem, setProblem] = useState<keyof typeof PROBLEM | null>(null);
  const prepare = async (current: () => boolean) => {
    setProblem(null);
    const token = Symbol();
    if (page) {
      page.current = token;
    }
    const latest = () => page === null || page.current === token;
    const result = await reviewAdminAction(targetId, viewerId).catch(
      () => ({ kind: 'unavailable' }) as const,
    );
    if (!current() || !latest()) {
      return null;
    }
    if (result.kind !== 'ready') {
      setProblem(result.kind);
      return null;
    }
    return {
      question: result.question,
      onRemove: async () => {
        if (!latest()) {
          return;
        }
        await remove({
          kind: 'remove_role',
          role: SHOWN_ADMIN,
          mode: 'reviewed',
          adminGrantReview: result.pair,
        });
      },
    };
  };
  return { problem, prepare };
}

export function AdminRemoveButton({ targetId, viewerId, remove, ...button }: Props) {
  const { problem, prepare } = useAdminQuestion({ targetId, viewerId, remove });
  return (
    <>
      <RemoveButton {...button} prepare={prepare} />
      {problem ? (
        <Notice tone="warning" role="alert">
          {PROBLEM[problem]}
        </Notice>
      ) : null}
    </>
  );
}
