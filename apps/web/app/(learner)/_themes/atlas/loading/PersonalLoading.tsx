import type { JSX } from 'react';
import { Times } from '../../_shared/pieces';
import { Line, LoadingPage, Shape } from '../../paper/parts';
import ui from '../../paper/ui.module.css';
import glass from '../disclosure.module.css';
import progress from '../progress.module.css';
import styles from './personal.module.css';

function Rows({ count }: { count: number }): JSX.Element {
  return (
    <div className={glass.card}>
      <Times count={count}>
        <div className={styles.row}>
          <Line width="45%" />
        </div>
      </Times>
    </div>
  );
}

export function AccountLoading({ empty }: { empty: boolean }): JSX.Element {
  return (
    <LoadingPage>
      <div className={ui.pane}>
        <div className={styles.identity}>
          <Shape className={styles.face} />
          <h2>
            <Line width="146px" />
          </h2>
          <Line width="174px" />
        </div>
        <Rows count={1} />
        <Rows count={empty ? 1 : 3} />
      </div>
    </LoadingPage>
  );
}

export function ProgressLoading(): JSX.Element {
  return (
    <LoadingPage>
      <div className={ui.pane}>
        <h1 className={ui.title}>Progress</h1>
        <div className={progress.summary}>
          <Times count={3}>
            <div className={styles.number}>
              <Line width="60%" />
              <Line width="32%" />
            </div>
          </Times>
        </div>
        <div className={progress.courses}>
          <h2>Recent courses</h2>
          <Rows count={3} />
        </div>
        <Rows count={1} />
      </div>
    </LoadingPage>
  );
}
