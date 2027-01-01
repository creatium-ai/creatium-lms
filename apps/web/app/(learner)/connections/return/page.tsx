import { CLOUD_FILE_STATE } from '@open-lms/contracts';
import { FinishConnection } from '../../_connections/FinishConnection';
import { HandBackFile } from '../../_connections/HandBackFile';
import { learnerPage, learnerTitle } from '../../_guard/learner-page';
import { currentTheme } from '../../_themes/current';

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const text = (value: string | string[] | undefined): string =>
  typeof value === 'string' ? value : '';

export const generateMetadata = learnerTitle<Props>('Connecting your account');

/** Where a provider sends the browser after its sign-in. The page itself only reads the address. */
export default learnerPage<Props>(async (_context, { searchParams }) => {
  const { state, code, error, picked_file_ids: picked } = await searchParams;
  const { Panel } = await currentTheme();
  if (text(state).startsWith(CLOUD_FILE_STATE)) {
    const answer = { state: text(state), code: text(code), fileId: text(picked) };
    return (
      <Panel>
        <HandBackFile {...answer} refused={text(error) !== ''} />
      </Panel>
    );
  }
  return (
    <Panel>
      <FinishConnection
        state={text(state)}
        code={text(code)}
        declined={text(error) === 'access_denied'}
        refused={text(error) !== ''}
      />
    </Panel>
  );
});
