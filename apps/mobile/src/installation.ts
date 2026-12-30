type Storage = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
};

const keyName = 'alerts.key';
const asked = 'alerts.asked';
const retired = 'alerts.retired';
const used = 'alerts.used';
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
  const saved = new Map<string, Promise<string>>();
  let question: Promise<boolean> | undefined;
  async function readKey(name: string) {
    const key = await store.getItemAsync(name);
    if (key) {
      return key;
    }
    const created = encode(await bytes(32));
    await store.setItemAsync(name, created);
    return created;
  }
  /** Each server gets a key of its own, so none can use it at another one. */
  function key(origin: string) {
    const name = `${keyName}.${origin.replace(/[^\w.-]/g, '_')}`;
    const reading =
      saved.get(name) ??
      readKey(name).catch((error) => {
        saved.delete(name);
        throw error;
      });
    saved.set(name, reading);
    return reading;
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

/** A token that has to go is remembered until Firebase took it back, also over a restart. */
export function retirement(store: Storage, unregister: () => Promise<void>) {
  let work = Promise.resolve();
  async function takeBack() {
    await unregister();
    await store.deleteItemAsync(used);
    await store.deleteItemAsync(retired);
  }
  function next(step: () => Promise<void>) {
    const done = work.then(step);
    work = done.catch(() => {});
    return done;
  }
  async function end() {
    await store.setItemAsync(retired, 'yes');
    await takeBack();
  }
  /** Takes the token back now. */
  const retire = () => next(end);
  /** Takes back a token that a server may have from before a restart. */
  function forget() {
    return next(async () => {
      if (await store.getItemAsync(used)) {
        await end();
      }
    });
  }
  /** Notes that a token goes to a server from now on. */
  const use = () => next(() => store.setItemAsync(used, 'yes'));
  /** Finishes what failed before. A new token waits for it. */
  function finish() {
    return next(async () => {
      if (await store.getItemAsync(retired)) {
        await takeBack();
      }
    });
  }
  return { retire, forget, finish, use };
}
