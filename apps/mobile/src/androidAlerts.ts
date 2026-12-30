import * as Notifications from 'expo-notifications';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { alerts } from './alerts';
import { installation, retirement } from './installation';

const android = 'android';
// Reuse Expo's channel for messages sent without a channel ID.
const channel = 'expo_notifications_fallback_notification_channel';

const again = 30_000;
let retry: ReturnType<typeof setTimeout> | undefined;

// Without internet Firebase cannot take a token back, so the app tries until it did.
async function unregister() {
  clearTimeout(retry);
  try {
    await Notifications.unregisterForNotificationsAsync();
  } catch (error) {
    retry = setTimeout(finish, again);
    throw error;
  }
}

const old = retirement(SecureStore, unregister);

function finish() {
  void old.finish().catch(() => {});
}

async function token(renew: boolean) {
  await (renew ? old.retire() : old.finish());
  await old.use();
  const result = await Notifications.getDevicePushTokenAsync();
  return result.type === android ? result.data : '';
}

function device() {
  const install = installation(SecureStore, Crypto.getRandomBytesAsync);
  let ready: Promise<unknown> | undefined;
  async function permission(current: () => boolean) {
    ready ??= Notifications.setNotificationChannelAsync(channel, {
      name: 'Notifications',
      importance: Notifications.AndroidImportance.HIGH,
    });
    await ready;
    return current() && install.permission(Notifications, current);
  }
  const { retire, forget } = old;
  return { key: install.key, id: Crypto.randomUUID, token, permission, retire, forget };
}

export function start() {
  const phone = alerts(device());
  finish();
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  const changes = Notifications.addPushTokenListener(({ type, data }) => {
    if (type === android && data) {
      phone.change(data);
    }
  });
  let last: string | undefined;
  function open(response: Notifications.NotificationResponse) {
    const id = response.notification.request.identifier;
    if (response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER && id !== last) {
      last = id;
      phone.tap();
    }
    Notifications.clearLastNotificationResponse();
  }
  const taps = Notifications.addNotificationResponseReceivedListener(open);
  const initial = Notifications.getLastNotificationResponse();
  if (initial) {
    open(initial);
  }
  function stop() {
    taps.remove();
    changes.remove();
    Notifications.setNotificationHandler(null);
  }
  return { ...phone, stop };
}
