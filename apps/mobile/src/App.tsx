import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Alert, Linking, View } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useNetworkState } from 'expo-network';
import { cancel, checked, choose, decide, empty, retrySetup, update, type Home } from './home';
import { setupAddress, setupLink } from './address';
import type { Site } from './company';
import { lookFailed, rechecked, requireCheck, restoreHome, savedHome } from './saved';
import { Brand } from './brand';
import { ConfirmScreen, FindScreen, SwitchScreen } from './Screens';
import { useAlerts } from './useAlerts';
import { useLook } from './look';
import { visibility } from './visibility';
import { Learner } from './Learner';
import { styles as s } from './tokens';

const key = 'lms.home';
type Open = (address: string) => void;

declare const process: { env: { EXPO_PUBLIC_LMS_URL?: string } };
const work = setupAddress(process.env.EXPO_PUBLIC_LMS_URL);

function forget() {
  void AsyncStorage.removeItem(key).catch(() => Alert.alert('Your LMS could not be forgotten.'));
}

async function readHome() {
  return restoreHome(await AsyncStorage.getItem(key).catch(() => null));
}

function incoming(raw: string | null) {
  const address = setupLink(raw);
  if (!address && raw?.startsWith('yourlms://setup')) {
    Alert.alert('This code does not open an LMS.');
  }
  return address;
}

function useHome(offline: boolean) {
  const disconnected = useRef(offline);
  disconnected.current = offline;
  const [home, setHome] = useState<Home>();
  useEffect(() => {
    let active = true;
    const ready = Promise.all([readHome(), Linking.getInitialURL().catch(() => null)]).then(
      ([saved, raw]) => {
        if (active) {
          setHome(choose(saved, incoming(raw ?? null), work, disconnected.current));
        }
      },
    );
    const sub = Linking.addEventListener('url', ({ url }) => {
      void ready.then(() => {
        if (active) {
          const address = incoming(url);
          setHome((last) => choose(last ?? empty, address, work, disconnected.current));
        }
      });
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  const saved = savedHome(home);
  useEffect(() => {
    if (saved === null) {
      forget();
    } else if (saved) {
      void AsyncStorage.setItem(key, saved).catch(() => {
        Alert.alert('Your LMS could not be saved.');
      });
    }
  }, [saved]);
  return { home, setHome };
}

function useOffline() {
  const { isConnected, isInternetReachable } = useNetworkState();
  return isConnected === false || isInternetReachable === false;
}

/** The LMS in use, with the way to another one over it. The one in use stays until another opens. */
function Current(props: Omit<ComponentProps<typeof Learner>, 'change'> & { open: Open }) {
  const { open, under, ...learner } = props;
  const [switching, setSwitching] = useState(false);
  function choose(address: string) {
    setSwitching(false);
    open(address);
  }
  return (
    <View style={s.fill} {...visibility(under)}>
      <Learner {...learner} under={under || switching} change={() => setSwitching(true)} />
      {switching && (
        <SwitchScreen
          offline={learner.offline}
          work={work}
          open={choose}
          close={() => setSwitching(false)}
        />
      )}
    </View>
  );
}

function useApp() {
  const offline = useOffline();
  const { home, setHome } = useHome(offline);
  const site = home?.site;
  const phone = useAlerts(home);
  function save(next: Site, page = false) {
    setHome((last) => last && update(last, next, page, offline));
  }
  function open(address: string) {
    setHome((last) => choose(last ?? empty, address, work, offline));
  }
  function checkActive(slug?: string) {
    setHome((last) => (last?.checking ? checked(last, slug, work, offline) : last));
  }
  function onSignIn(address: string) {
    setHome((last) => last && requireCheck(last, address));
  }
  function checkSaved(match: boolean, slug?: string) {
    setHome((last) => last && rechecked(last, match, slug));
  }
  const recheck = home?.recheck ? checkSaved : undefined;
  useLook(offline || home?.restoring ? undefined : home, save, (missing) => {
    setHome((last) =>
      last && last.site?.address === site?.address && last.slot === home?.slot
        ? lookFailed(last, missing)
        : last,
    );
  });
  const setup =
    home && (!home.opened || home.failed)
      ? {
          failed: home.failed,
          retry: () => setHome((last) => last && retrySetup(last)),
        }
      : undefined;
  return { home, setHome, site, offline, save, open, setup, checkActive, recheck, onSignIn, phone };
}

function pages(app: ReturnType<typeof useApp>) {
  const { home, setHome, site, offline, save, open, setup, checkActive } = app;
  const { slot = 0, pending, checking, opened, restoring, previous, previousRecheck } = home ?? {};
  const leave =
    setup && !opened && !restoring ? () => setHome((last) => last && cancel(last)) : undefined;
  // A saved page with a pending check gets a fresh load when it returns.
  const layers = [
    [previousRecheck ? undefined : previous, home?.previousEntry, slot - 1],
    [app.phone.waiting ? undefined : site, home?.entry, slot],
  ] as const;
  return layers.map(
    ([each, entry, index]) =>
      each && (
        <View key={index + ':' + (entry ?? each.address)} style={s.layer}>
          <Brand value={each.color}>
            <Current
              site={each}
              alerts={app.phone.alerts}
              previous={previous}
              entry={entry}
              setup={each === site ? setup : undefined}
              under={each !== site || !!pending}
              checkActive={checking && each === site ? checkActive : undefined}
              onSignIn={app.onSignIn}
              recheck={each === site ? app.recheck : undefined}
              leave={leave}
              save={each === site ? save : () => {}}
              {...{ offline, open }}
            />
          </Brand>
        </View>
      ),
  );
}

export function App() {
  const app = useApp();
  const { home, setHome, open } = app;
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style="dark" />
      {home?.site === null && !home.pending && (
        <FindScreen work={work} open={open} offline={app.offline} />
      )}
      {/* The LMS in use stays as it is under a new one, until that one opens. */}
      {pages(app)}
      {home?.pending && (
        <ConfirmScreen
          address={home.pending}
          answer={(open) => setHome((last) => last && decide(last, open, app.offline))}
        />
      )}
    </SafeAreaProvider>
  );
}
