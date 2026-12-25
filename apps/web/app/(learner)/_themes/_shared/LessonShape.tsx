import type { JSX } from 'react';
import { StepsRow } from '../../_course/AfterItem.styles';
import {
  Head,
  KindBox,
  Lessons,
  ModuleTitle,
  Name,
  Number,
  RowBox,
  Rows,
  Sheet,
  Words,
} from '../../_course/Curriculum.styles';
import { About, Card } from '../../_course/LessonCard.styles';
import { Column, ListRoom, Split } from '../../_course/Outline.styles';
import { CoverBox } from '../../_course/Video.styles';
import { useLook } from './look';
import { Line, Shape, Times } from './pieces';

const LISTED = 3;
const CLOSED = 2;

function ModuleShape(): JSX.Element {
  return (
    <ModuleTitle>
      <span>
        <Number />
        <Name>
          <Line width="60%" />
        </Name>
      </span>
    </ModuleTitle>
  );
}

function RowShape(): JSX.Element {
  return (
    <li>
      <RowBox>
        <KindBox />
        <Words>
          <Line width="75%" />
          <Line width="45%" />
        </Words>
      </RowBox>
    </li>
  );
}

function CurriculumShape(): JSX.Element {
  const { loading: styles } = useLook();
  return (
    <Sheet>
      <Head>
        <div>
          <h2>
            <Line width="110px" />
          </h2>
          <p>
            <Line width="80px" />
          </p>
        </div>
        <Shape className={styles.ring} />
      </Head>
      <Lessons>
        <section>
          <ModuleShape />
          <Rows>
            <Times count={LISTED}>
              <RowShape />
            </Times>
          </Rows>
        </section>
        <Times count={CLOSED}>
          <section>
            <ModuleShape />
          </section>
        </Times>
      </Lessons>
    </Sheet>
  );
}

/** A lesson with its course beside it: the same parts, with nothing in them. */
export function LessonShape(): JSX.Element {
  const { loading: styles } = useLook();
  return (
    <Split data-lesson-page>
      <Column>
        <span className={styles.back}>
          <Line width="120px" />
        </span>
        <CoverBox>
          <Shape className={styles.ring} />
        </CoverBox>
        <Card as="div">
          <About>
            <h1>
              <Line width="60%" />
            </h1>
            <p>
              <Line width="110px" />
            </p>
          </About>
          <StepsRow as="div" data-in-reach>
            <Shape className={styles.step} />
            <Shape className={styles.step} />
          </StepsRow>
        </Card>
      </Column>
      <ListRoom>
        <CurriculumShape />
      </ListRoom>
    </Split>
  );
}
