'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Soft } from '../_upload/styles';
import type { CloudSource } from './cloud-api';
import { CLOUD_COPY as C } from './cloud-copy';
import { CloudList } from './CloudList';
import * as S from './cloud-styles';
import { OpenTitle } from './OpenTitle';
import type { CloudPicking, CloudView } from './useCloudPick';

interface CloudButtonsProps {
  sources: CloudSource[];
  cloud: CloudPicking;
}

/** The other places a file can come from. Nothing while the company has set up none. */
export function CloudButtons({ sources, cloud }: CloudButtonsProps): JSX.Element | null {
  if (sources.length === 0) {
    return null;
  }
  return (
    <>
      <S.Places>
        <Soft>{C.lead}</Soft>
        {sources.map((source) => (
          <Button
            key={source.provider}
            size="sm"
            variant="secondary"
            onClick={() => cloud.start(source)}
          >
            {source.name}
          </Button>
        ))}
      </S.Places>
      {cloud.problem ? (
        <Notice tone="warning" role="alert">
          {cloud.problem}
        </Notice>
      ) : null}
    </>
  );
}

interface CloudOpenProps {
  view: Exclude<CloudView, { kind: 'closed' }>;
  cloud: Pick<CloudPicking, 'api' | 'cancel' | 'pick'>;
}

/** In place of the area for a file of this computer, while a file is picked elsewhere. */
export function CloudOpen({ view, cloud: { api, cancel, pick } }: CloudOpenProps): JSX.Element {
  const { name: from, listed } = view.source;
  if (view.kind === 'list') {
    const { ticket } = view;
    return (
      <CloudList
        api={api}
        from={from}
        ticket={ticket}
        onPick={({ id: fileId, name: fileName }) => pick({ from, ticket, fileId, fileName })}
        onCancel={cancel}
      />
    );
  }
  return (
    <S.Open>
      <S.Head>
        <OpenTitle text={C.waiting(from)} />
        <Button size="sm" variant="secondary" onClick={cancel}>
          {C.cancel}
        </Button>
      </S.Head>
      <Soft>{listed ? C.listed : C.picked}</Soft>
    </S.Open>
  );
}
