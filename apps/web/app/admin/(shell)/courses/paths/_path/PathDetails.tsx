'use client';

import type { LearningPath } from '@open-lms/contracts';
import { Lozenge } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import * as H from '../../_course/hero-styles';
import { useCoursePicture } from '../../_cover/useCoursePicture';
import { PATHS_COPY } from '../_copy/paths';
import { PATH_COPY as C } from './path-copy';

export interface PathDetailsProps {
  path: LearningPath;
  /** Whether anybody has the path. Null for someone who may not see that. */
  isGiven: boolean | null;
  /** What is done with the path itself. */
  children?: ReactNode;
}

const Standing = ({ isGiven }: { isGiven: boolean }): JSX.Element => (
  <Lozenge tone={isGiven ? 'success' : 'neutral'}>{isGiven ? C.assigned : C.notAssigned}</Lozenge>
);

/** The top of a path's page: its name, what it is for and what to do with it, beside its picture. */
export function PathDetails({ path, isGiven, children }: PathDetailsProps): JSX.Element {
  const { title, description, courses } = path;
  return (
    <H.Hero role="group" aria-label={C.details}>
      <H.Picture src={useCoursePicture({ title, thumbnailUrl: null })} alt="" />
      <H.About>
        {isGiven === null ? null : (
          <H.Tags>
            <Standing isGiven={isGiven} />
          </H.Tags>
        )}
        <H.Name>{title}</H.Name>
        {description?.trim() ? <H.Text>{description}</H.Text> : null}
        {courses.length === 0 ? <H.Text>{PATHS_COPY.what}</H.Text> : null}
        <H.Actions>{children}</H.Actions>
      </H.About>
    </H.Hero>
  );
}
