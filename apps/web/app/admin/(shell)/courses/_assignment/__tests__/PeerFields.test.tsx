import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { ASSIGNMENT_COPY as C } from '../assignment-copy';
import { noPeers } from '../peer-lesson';
import { PeerFields } from '../PeerFields';

afterEach(cleanup);

const show = (over = {}, isFixed = false) => {
  const set = vi.fn();
  const peers = { ...noPeers(), ...over };
  renderInTheme(<PeerFields peers={peers} errors={undefined} isFixed={isFixed} set={set} />);
  return { set, peers };
};

describe('who reviews an assignment', () => {
  it('is a trainer until other learners are chosen', () => {
    const { set } = show();
    expect(screen.queryByText(C.questions)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: C.learners }));
    expect(set).toHaveBeenCalledWith({ byLearners: true });
  });

  it('asks between two and five questions', () => {
    const { set, peers } = show({ byLearners: true });
    expect(screen.queryByRole('button', { name: C.remove(1) })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: C.addQuestion }));
    expect(set.mock.calls[0]?.[0].questions).toHaveLength(peers.questions.length + 1);
  });

  it('stays as it is once learners review each other', () => {
    show({ byLearners: true }, true);
    expect(screen.getByText(C.begun)).toBeTruthy();
    expect(screen.queryByRole('button', { name: C.addQuestion })).toBeNull();
    expect((screen.getByLabelText(C.question(1)) as HTMLInputElement).disabled).toBe(true);
  });
});
