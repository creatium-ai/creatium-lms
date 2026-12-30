type Storage = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
};

const keyName = 'alerts.key';
const asked = 'alerts.asked';
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function encode(bytes: Uint8Array) {
  let result = '';
  let bits = 0;
  let count = 0;
  for (const byte of bytes) {
    bits = (bits << 8) | byte;
    count += 8;
    while (count >= 6) {
      count -= 6;
      result += alphabet[(bits >>> count) & 63];
    }
  }
  return result + alphabet[(bits << (6 - count)) & 63];
}

type Permission = { granted: boolean; canAskAgain: boolean };
type Permissions = {
  getPermissionsAsync: () => Promise<Permission>;
  requestPermissionsAsync: () => Promise<Pick<Permission, 'granted'>>;
};

export function installation(store: Storage, bytes: (size: number) => Promise<Uint8Array>) {
  let saved: Promise<string> | undefined;
  let question: Promise<boolean> | undefined;
  async function readKey() {
    const key = await store.getItemAsync(keyName);
    if (key) {
      return key;
    }
    const created = encode(await bytes(32));
    await store.setItemAsync(keyName, created);
    return created;
  }
  function key() {
    return (saved ??= readKey().catch((error) => {
      saved = undefined;
      throw error;
    }));
  }
  async function permission(phone: Permissions, current: () => boolean) {
    const { granted, canAskAgain } = await phone.getPermissionsAsync();
    if (granted || !canAskAgain || (await store.getItemAsync(asked)) || !current()) {
      return granted;
    }
    question ??= ask(phone);
    return question;
  }
  async function ask(phone: Permissions) {
    const [answer] = await Promise.all([
      phone.requestPermissionsAsync(),
      store.setItemAsync(asked, 'yes'),
    ]);
    return answer.granted;
  }
  return { key, permission };
}
