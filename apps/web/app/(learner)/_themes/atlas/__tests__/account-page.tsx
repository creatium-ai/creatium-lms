import type { SettingsProps } from '../../types';
import { Frame } from '../Frame';
import { Settings } from '../Settings';

export const EMAIL = 'ines@example.org';
export const NAME = 'Ines Moreau';
export const LMS = [
  {
    name: 'Brook',
    id: 'lake',
    role: 'Reader',
    open: true,
    runs: false,
    logo: null,
    address: null,
  },
];

export function page(props: Partial<SettingsProps> = {}, canChangeName = true) {
  return (
    <Frame
      person={{ name: NAME, hasAdminAccess: canChangeName }}
      account={{ email: EMAIL, canChangeName }}
      brand={{ logo: 'Lake', owner: 'Lake', picture: null }}
      background={null}
      look={null}
      signOutPath={canChangeName ? '/exit' : null}
    >
      <Settings connectors={[]} {...props} />
    </Frame>
  );
}
