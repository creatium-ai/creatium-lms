import type { JSX } from 'react';
import { StepsRow } from '../../_course/AfterItem.styles';
import { Lines, Title, TitleRow } from '../../_course/CourseView.styles';
import { Column, Head, Items, Modules, Panel as List, Split } from '../../_course/Outline.styles';
import { ModuleTitle, Name, RowBox } from '../../_course/OutlineRow.styles';
import { CoverBox } from '../../_course/Video.styles';
import { useLook } from './look';
import { Line, Shape, Times } from './pieces';

const LISTED = 3;
const CLOSED = 3;
/** What a video's cover says, unseen: it wraps as it will once it is there. */
const RULES = [
  { text: 'It is completed once you have watched all of it.' },
  {
    text: 'Only time the video really plays counts. Skipping ahead or playing faster adds none.',
    isMore: true,
  },
];

/** A video or a package. A page elsewhere says other words in the same frame. */
function PlayerShape(): JSX.Element {
  const { loading: styles } = useLook();
  return (
    <CoverBox>
      <Shape className={styles.start} />
      <Lines>
        {RULES.map(({ text, isMore }) => (
          <p key={text} data-more={isMore}>
            <Shape isText>{text}</Shape>
          </p>
        ))}
      </Lines>
    </CoverBox>
  );
}

function ModuleShape(): JSX.Element {
  return (
    <ModuleTitle>
      <span>
        <Name>
          <Line width="60%" />
        </Name>
      </span>
    </ModuleTitle>
  );
}

function ListShape(): JSX.Element {
  const { loading: styles } = useLook();
  return (
    <List>
      <Head>
        <Shape className={styles.ring} />
        <div>
          <h2>
            <Line width="130px" />
          </h2>
          <p>
            <Line width="80px" />
          </p>
        </div>
      </Head>
      <Modules data-open={false}>
        <ModuleShape />
        <Items>
          <Times count={LISTED}>
            <li>
              <RowBox>
                <Shape className={styles.mark} />
                <Name>
                  <Line width="75%" />
                </Name>
              </RowBox>
            </li>
          </Times>
        </Items>
        <Times count={CLOSED}>
          <ModuleShape />
        </Times>
      </Modules>
    </List>
  );
}

/** The shared player's page: the same parts, with nothing in them. */
export function ItemShape(): JSX.Element {
  const { loading: styles } = useLook();
  return (
    <Split>
      <Column>
        <span className={styles.back}>
          <Line width="120px" />
        </span>
        <PlayerShape />
        <TitleRow>
          <Title>
            <h1>
              <Line width="60%" />
            </h1>
            <p>
              <Line width="110px" />
            </p>
          </Title>
          <StepsRow as="div" data-in-reach>
            <Shape className={styles.step} />
            <Shape className={styles.step} />
          </StepsRow>
        </TitleRow>
      </Column>
      <ListShape />
    </Split>
  );
}
