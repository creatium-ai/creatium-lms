import * as Notifications from 'expo-notifications';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { alerts } from './alerts';
import { installation } from './installation';

const android = 'android';
// Reuse Expo's channel for messages sent without a channel ID.
const channel = 'expo_notifications_fallback_notification_channel';

async function token(renew: boolean) {
  if (renew) {
    await Notifications.unregisterForNotificationsAsync();
  }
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
  return { key: install.key, id: Crypto.randomUUID, token, permission };
}

export function start() {
  const phone = alerts(device());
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
