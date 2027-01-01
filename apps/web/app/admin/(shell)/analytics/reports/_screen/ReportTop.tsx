'use client';

import { ChevronLeftIcon, PageHeader } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { Fact } from '../../../../_ui/parts';
import { Back } from '../../../../_ui/settings-styles';
import * as C from '../_copy';

interface ReportTopProps {
  title: string;
  fact?: string;
  actions?: ReactNode;
  /** The way back. To all saved reports unless said. */
  back?: { href: string; label: string };
}

const TO_REPORTS = { href: C.REPORTS_PATH, label: C.REPORTS };

/** The top of a page of reports: the way back, its name and what it is about. */
export function ReportTop(props: ReportTopProps): JSX.Element {
  const { title, fact, actions, back = TO_REPORTS } = props;
  return (
    <PageHeader
      breadcrumbs={
        <Back href={back.href}>
          <ChevronLeftIcon size={18} />
          {back.label}
        </Back>
      }
      title={title}
      description={fact ? <Fact>{fact}</Fact> : undefined}
      actions={actions}
    />
  );
}
