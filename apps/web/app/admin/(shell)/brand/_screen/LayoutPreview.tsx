'use client';

import type { BrandLook, LearnerLayout, LearnerThemeId } from '@open-lms/contracts';
import type { CSSProperties, JSX } from 'react';
import { MakerColors as PaperColors } from '../../../../(learner)/_themes/paper/maker-colors';
import { MakerColors as RoomColors } from '../../../../(learner)/_themes/studio/maker-colors';
import { roomStyle } from '../../../../(learner)/_themes/studio/room-style';
import { learnerStyle } from '../../../../_brand/learner-colors';
import { LearnerLayoutScope } from '../../../../_brand/LearnerLayoutScope';
import { PageText } from '../../../../_page/page-styles';
import * as S from './layout-styles';

interface LayoutPreviewProps {
  layout: LearnerLayout;
  theme: LearnerThemeId;
  look: BrandLook;
  /** The picture behind the pages: the company's own, or the theme's. */
  picture: string | null;
}

const PAPER = 'var(--paper, #fefbf6)';
const PAPER_VEIL = `color-mix(in srgb, ${PAPER} 90%, transparent)`;
const ROOM = 'rgb(var(--tint, 26 24 23))';
const ROOM_VEIL = 'rgb(var(--tint, 10 8 7) / 54%)';

/** As the frames draw it: see `shell.module.css` of Paper and of the Room. */
function groundOf({ layout, theme, picture }: LayoutPreviewProps): string {
  const [color, veil] = theme === 'studio' ? [ROOM, ROOM_VEIL] : [PAPER, PAPER_VEIL];
  return layout.ground === 'plain' || picture === null
    ? color
    : `linear-gradient(${veil}, ${veil}), url(${JSON.stringify(picture)}) center / cover`;
}

/** A piece of a lesson as learners get it. It follows every choice on the page at once. */
export function LayoutPreview(props: LayoutPreviewProps): JSX.Element {
  const { layout, theme, look } = props;
  const isRoom = theme === 'studio';
  const Colors = isRoom ? RoomColors : PaperColors;
  const colors: CSSProperties = isRoom ? roomStyle(look) : learnerStyle(look);
  return (
    <S.Ground aria-hidden="true" style={{ ...colors, background: groundOf(props) }}>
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
