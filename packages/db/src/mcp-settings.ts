import { and, eq } from 'drizzle-orm';
import { recordAudit } from './audit.js';
import { type McpSettingsChange } from './audit-mcp.js';
import { openScene } from './people/change.js';
import type { PeopleActor, PeoplePolicy } from './people/types.js';
import { MCP_FIELDS, MCP_TOOL_GROUPS, mcpSettings, type McpToolGroupName } from './schema.js';
import type { Database } from './sign-in.js';

type Settings = Omit<typeof mcpSettings.$inferSelect, 'organisationId'>;
/** `groupsOff` names every group that is off. Left out, the groups stay as they are. */
export type McpSettingsInput = Omit<Settings, 'groupsOff'> & {
  groupsOff?: readonly McpToolGroupName[];
};

const columns = {
  enabled: mcpSettings.enabled,
  chatgpt: mcpSettings.chatgpt,
  claude: mcpSettings.claude,
  groupsOff: mcpSettings.groupsOff,
  version: mcpSettings.version,
};

// Version zero represents installations with no organisation override. The server gate is separate.
export async function getMcpSettings(db: Database, organisationId: string): Promise<Settings> {
  const [row] = await db
    .select(columns)
    .from(mcpSettings)
    .where(eq(mcpSettings.organisationId, organisationId));
  return row ?? { enabled: true, chatgpt: true, claude: true, groupsOff: [], version: 0 };
}

type Change = { status: 'updated'; settings: Settings } | { status: 'conflict' | 'not_allowed' };

/** Claim the expected version, including concurrent first writes when there is no row to lock. */
async function saveVersion(tx: Database, organisationId: string, input: Settings) {
  const { enabled, chatgpt, claude, groupsOff, version } = input;
  const next = { enabled, chatgpt, claude, groupsOff, version: version + 1 };
  const sameVersion = and(
    eq(mcpSettings.organisationId, organisationId),
    eq(mcpSettings.version, version),
  );
  const [settings] =
    version === 0
      ? await tx
          .insert(mcpSettings)
          .values({ ...next, organisationId })
          .onConflictDoNothing()
          .returning(columns)
      : await tx.update(mcpSettings).set(next).where(sameVersion).returning(columns);
  return settings;
}

const notIn = (groups: Settings['groupsOff'], others: Settings['groupsOff']) =>
  groups.filter((group) => !others.includes(group));

function changeOf(before: Settings, after: Settings): McpSettingsChange {
  const toolsOff = notIn(after.groupsOff, before.groupsOff);
  const toolsOn = notIn(before.groupsOff, after.groupsOff);
  const fields = MCP_FIELDS.filter((field) => before[field] !== after[field]);
  const tools = toolsOff.length + toolsOn.length > 0 ? (['tools'] as const) : [];
  return { changed: [...fields, ...tools], toolsOff, toolsOn };
}

/** Everything as it will stand, with the groups in one order. */
function wanted(before: Settings, { groupsOff, ...input }: McpSettingsInput): Settings {
  const off = groupsOff ?? before.groupsOff;
  return { ...input, groupsOff: MCP_TOOL_GROUPS.filter((group) => off.includes(group)) };
}

export function updateMcpSettings(
  db: Database,
  actor: PeopleActor,
  policy: PeoplePolicy,
  input: McpSettingsInput,
): Promise<Change> {
  return db.transaction(async (tx): Promise<Change> => {
    if (!(await openScene(tx, actor, policy))) {
      return { status: 'not_allowed' };
    }
    const { organisationId } = actor;
    const before = await getMcpSettings(tx, organisationId);
    if (before.version !== input.version) {
      return { status: 'conflict' };
    }
    const after = wanted(before, input);
    const details = changeOf(before, after);
    if (details.changed.length === 0) {
      return { status: 'updated', settings: before };
    }
    const settings = await saveVersion(tx, organisationId, after);
    if (!settings) {
      return { status: 'conflict' };
    }
    await recordAudit(tx, actor, {
      action: 'mcp.settings_updated',
      targetId: organisationId,
      details,
    });
    return { status: 'updated', settings };
  });
}
