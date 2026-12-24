import { expect, it } from 'vitest';
import { answerOrder } from '../answer-order';

it('takes answers in the order they were asked for', () => {
  const order = answerOrder();
  const first = order.ask();
  const second = order.ask();
  expect(first()).toBe(true);
  expect(second()).toBe(true);
});

it('leaves out an answer that comes after a newer one', () => {
  const order = answerOrder();
  const first = order.ask();
  const second = order.ask();
  expect(second()).toBe(true);
  expect(first()).toBe(false);
  expect(order.ask()()).toBe(true);
});
