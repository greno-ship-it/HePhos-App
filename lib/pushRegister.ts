// Device registration (P1.5) — register this device's Expo push token so the F-C
// notify() pipeline can reach it. Closes the standing device_label task: the label is
// derived from the device name/model. Best-effort and fail-closed: on Expo Go, denied
// permission, web, a simulator, or a missing EAS projectId it returns {registered:false}
// with a reason and NEVER throws — real push delivery needs a dev build (HUMAN_ACTION).

import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { authedFetch } from './api';

export interface RegisterResult {
  registered: boolean;
  reason?: string;
  device_label?: string;
}

export async function registerForPush(): Promise<RegisterResult> {
  try {
    if (Platform.OS !== 'ios' && Platform.OS !== 'android') {
      return { registered: false, reason: 'push only on ios/android' };
    }
    if (!Device.isDevice) {
      return { registered: false, reason: 'not a physical device' };
    }

    let status = (await Notifications.getPermissionsAsync()).status;
    if (status !== 'granted') {
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== 'granted') {
      return { registered: false, reason: 'notification permission denied' };
    }

    // Throws in Expo Go / without an EAS projectId — caught below (graceful).
    const tokenResp = await Notifications.getExpoPushTokenAsync();
    const expo_token = tokenResp.data;

    const device_label = Device.deviceName || Device.modelName || `${Platform.OS} device`;
    const res = await authedFetch('/devices/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expo_token, device_label, platform: Platform.OS }),
    });
    if (!res.ok) {
      return { registered: false, reason: `register returned ${res.status}` };
    }
    return { registered: true, device_label };
  } catch (e) {
    return { registered: false, reason: e instanceof Error ? e.message : 'push unavailable' };
  }
}
