import { Dialog, Table, type TableColumn } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { SCORES_COPY as C, type Score } from './score-words';
import { ScoreText } from './ScoreText';
import * as S from './styles';

const COLUMNS: TableColumn<Score>[] = [
  { key: 'lesson', header: C.lesson, cell: (score) => score.lesson },
  { key: 'score', header: C.score, cell: (score) => <ScoreText score={score} /> },
];
/** Two short columns, which a phone has room for. */
const NARROWEST = 240;

interface ScoresDialogProps {
  scores: readonly Score[];
  title: string;
  onClose: () => void;
}

/** Every score of one person in one course, a line for each lesson. */
export function ScoresDialog({ scores, title, onClose }: ScoresDialogProps): JSX.Element {
  return (
    <Dialog open title={title} phone="sheet" onClose={onClose}>
      <S.FullHeight>
        <Table
          caption={title}
          columns={COLUMNS}
          rows={scores}
          getRowId={({ key }) => key}
          minWidth={NARROWEST}
        />
      </S.FullHeight>
    </Dialog>
  );
}
