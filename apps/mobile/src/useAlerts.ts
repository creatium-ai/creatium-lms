import { useEffect, useLayoutEffect, useState } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import type { WebViewNavigation } from 'react-native-webview';
import type { Props, useHistory } from './usePage';
import type { Alerts } from './alerts';
import type { Home } from './home';
import type { Site } from './company';

type PageView = ReturnType<typeof useHistory>['view'];

export function usePageAlerts(props: Props, view: PageView, page?: WebViewNavigation) {
  const [alerts] = useState(() =>
    props.alerts?.page(props.site.address, (script) => view.current?.injectJavaScript(script)),
  );
  const checked =
    !props.under && !props.checkActive && !props.offline && !props.setup && !props.recheck;
  useEffect(() => {
    if (checked && page && alerts) {
      alerts.show(page.url);
      return alerts.pause;
    }
  }, [checked, page, alerts]);
  useLayoutEffect(
    () => () => {
      void alerts?.leave();
    },
    [alerts],
  );
  return alerts;
}

function enabled() {
  return Platform.OS === 'android' && Constants.expoConfig?.extra?.alerts === true;
}

function usePhone() {
  const [phone, setPhone] = useState<Alerts | null | undefined>(enabled() ? null : undefined);
  useEffect(() => {
    if (!enabled()) {
      return;
    }
    let active = true;
    let stop: (() => void) | undefined;
    void import('./androidAlerts')
      .then(({ start }) => {
        if (active) {
          const service = start();
          stop = service.stop;
          setPhone(service);
        }
      })
      .catch(() => setPhone(undefined));
    return () => {
      active = false;
      stop?.();
    };
  }, []);
  return phone;
}

// The new WebView may change the shared session as soon as it mounts.
export function useAlerts(home?: Home) {
  const previous = home?.previous;
  const phone = usePhone();
  const [removed, setRemoved] = useState<Site>();
  useEffect(() => {
    if (phone && previous) {
      let active = true;
      void Promise.resolve(phone.leave()).then(() => {
        if (active) {
          setRemoved(previous);
        }
      });
      return () => {
        active = false;
      };
    }
    setRemoved(undefined);
  }, [phone, previous]);
  const waiting = phone === null || (!!phone && !!previous && removed !== previous);
  return { alerts: phone ?? undefined, waiting };
}
