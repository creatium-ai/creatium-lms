'use client';

import type { CSSProperties, JSX } from 'react';
import { MakerColors as PaperColors } from '../../../../(learner)/_themes/paper/maker-colors';
import { MakerColors as RoomColors } from '../../../../(learner)/_themes/studio/maker-colors';
import { roomStyle } from '../../../../(learner)/_themes/studio/room-style';
import { learnerStyle } from '../../../../_brand/learner-colors';
import { LearnerLayoutScope } from '../../../../_brand/LearnerLayoutScope';
import { PageText } from '../../../../_page/page-styles';
import { groundOf, type Shown } from './layout-ground';
import * as S from './layout-styles';

/** A piece of a lesson as learners get it. It follows every choice on the page at once. */
export function LayoutPreview(props: Shown): JSX.Element {
  const { layout, theme, look } = props;
  const isRoom = theme === 'studio';
  const Colors = isRoom ? RoomColors : PaperColors;
  const colors: CSSProperties = isRoom ? roomStyle(look) : learnerStyle(look);
  return (
    <S.Ground aria-hidden="true" style={colors}>
      <S.Behind style={groundOf(props)} />
      <LearnerLayoutScope layout={layout}>
        <Colors>
          <S.Lesson>
            <PageText>
              <h3>Listen first</h3>
              <p>Let the other person finish. Then say in your own words what you heard.</p>
              <p>Ask one question before you answer.</p>
            </PageText>
          </S.Lesson>
        </Colors>
      </LearnerLayoutScope>
    </S.Ground>
  );
}
