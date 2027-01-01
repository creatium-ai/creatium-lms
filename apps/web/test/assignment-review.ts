import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, type MockInstance } from 'vitest';

/** The write may have reached the server even when its reply never arrives. */
export async function expectAssignmentReview(send: MockInstance, refresh: MockInstance) {
  const reply = Promise.withResolvers<never>();
  send.mockClear().mockImplementationOnce(() => reply.promise);
  const dialog = screen.getByRole('dialog');
  const form = within(dialog);
  fireEvent.click(form.getByRole('button', { name: 'Assign' }));
  await waitFor(() => expect(send).toHaveBeenCalledOnce());
  fireEvent.click(form.getByRole('button', { name: 'Assigning', busy: true }));
  fireEvent.keyDown(dialog, { key: 'Escape', code: 'Escape' });
  expect(screen.getByRole('dialog')).toBe(dialog);
  expect(send).toHaveBeenCalledOnce();

  reply.reject(new Error('Connection lost'));
  await form.findByText(/check the current assignments/i);
  expect(form.queryByRole('button', { name: 'Assign' })).toBeNull();
  const done = form.getByRole('button', { name: 'Done' });
  await waitFor(() => expect(document.activeElement).toBe(done));
  expect(refresh).not.toHaveBeenCalled();
  fireEvent.click(done);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(refresh).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledOnce();
}
