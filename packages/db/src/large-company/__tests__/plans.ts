import type pg from 'pg';
import { type Statements } from '../measure/measure.js';

export interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Actual Rows': number;
  'Actual Loops': number;
  Plans?: PlanNode[];
}

export type Asked = Statements['asked'][number];

const nodesOf = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(nodesOf)];

/** Every step of the plans of these statements, run again with the values they were sent with. */
export async function stepsOf(pool: pg.Pool, asked: readonly Asked[]): Promise<PlanNode[]> {
  const steps: PlanNode[] = [];
  for (const { text, values } of asked) {
    const { rows } = await pool.query<{ 'QUERY PLAN': { Plan: PlanNode }[] }>(
      `explain (analyze, format json) ${text}`,
      values,
    );
    steps.push(...nodesOf(rows[0]['QUERY PLAN'][0].Plan));
  }
  return steps;
}

/** The tables read from end to end. */
export const readWhole = (steps: readonly PlanNode[]): string[] =>
  steps.flatMap((step) => (step['Node Type'] === 'Seq Scan' ? [step['Relation Name'] ?? ''] : []));

/** How often this table was gone back to. */
export const timesRead = (steps: readonly PlanNode[], table: string): number =>
  steps
    .filter((step) => step['Relation Name'] === table)
    .reduce((times, step) => times + step['Actual Loops'], 0);
