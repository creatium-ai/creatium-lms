import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { renderMaker } from '../../../../test/render';
import { Table } from '../Table';

it('names the column on each of its parts, so an app can fold one away in a narrow table', () => {
  const { container } = renderMaker(
    <Table
      caption="Learners"
      columns={[
        { key: 'name', header: 'Learner', cell: () => 'Asha' },
        { key: 'enrolled', header: 'Enrolled', cell: () => '2 Nov' },
      ]}
      rows={[{ id: 'a' }]}
      getRowId={(row) => row.id}
    />,
  );
  expect(screen.getByRole('columnheader', { name: 'Enrolled' })).toHaveAttribute(
    'data-column',
    'enrolled',
  );
  expect(screen.getByRole('cell', { name: '2 Nov' })).toHaveAttribute('data-column', 'enrolled');
  expect(container.querySelectorAll('col[data-column="enrolled"]')).toHaveLength(1);
});
