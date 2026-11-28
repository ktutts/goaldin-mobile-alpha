import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, Device } from 'react-native-ble-plx';
import type { ConnectedDevice } from '../core/deviceTypes';

// One manager for discovery AND GATT connections. Creating a new BleManager per
// component can interrupt scans and leave subscriptions behind.
let manager: BleManager | null = null;
export function getBluetoothManager(): BleManager {
  if (!manager) manager = new BleManager();
  return manager;
}

async function requestBluetoothPermissions(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (Number(Platform.Version) >= 31) {
    const result = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
    ]);
    if (result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] !== PermissionsAndroid.RESULTS.GRANTED ||
        result[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('Bluetooth permission denied. Allow Nearby devices for GOAL’D IN in Android settings.');
    }
  } else {
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
    if (result !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('Bluetooth discovery requires location permission on this Android version.');
    }
  }
}

// Advertising the standard Heart Rate Service is the strongest evidence.
const HR_SERVICE_PREFIX = '0000180d-';
function hasHrService(device: Device): boolean {
  return (device.serviceUUIDs ?? []).some(uuid => {
    const normal = uuid.toLowerCase();
    return normal === '180d' || normal.startsWith(HR_SERVICE_PREFIX);
  });
}

function candidateName(name: string): boolean {
  // Names are only hints. We verify actual GATT 180D after the user taps Connect.
  return /\b(garmin|instinct|polar|heart|hrm|hr-|tickr|wahoo|coros|suunto|h10|h9|ver(i|ity)|scosche|whoop)\b/i.test(name);
}

let scanSerial = 0;
export async function scanForBluetoothDevices(durationMs = 8000): Promise<ConnectedDevice[]> {
  await requestBluetoothPermissions();
  const ble = getBluetoothManager();
  const state = await ble.state();
  if (state !== 'PoweredOn') {
    throw new Error('Turn on Bluetooth on your phone, then try Find Heart-Rate Monitors again.');
  }
  const found = new Map<string, ConnectedDevice>();
  const serial = ++scanSerial;
  ble.stopDeviceScan();
  return new Promise((resolve, reject) => {
    let settled = false;
    let timeout: ReturnType<typeof setTimeout> | null = null;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      if (serial === scanSerial) ble.stopDeviceScan();
      if (error) reject(error);
      else resolve([...found.values()].sort((a,b) =>
        Number(b.type === 'heart_rate') - Number(a.type === 'heart_rate') || a.name.localeCompare(b.name)));
    };
    try {
      ble.startDeviceScan(null, { allowDuplicates: false }, (error, device) => {
        if (error) { finish(new Error('Bluetooth scan failed: ' + error.message)); return; }
        if (!device || settled) return;
        const name = device.name || device.localName || 'Heart-rate sensor';
        const advertisesHR = hasHrService(device);
        if (!advertisesHR && !candidateName(name)) return; // hide unrelated TVs/printers
        found.set(device.id, {
          id: device.id,
          name,
          type: advertisesHR ? 'heart_rate' : 'other',
          connected: false,
          supportedMetrics: advertisesHR ? ['heart_rate_bpm'] : [],
        });
      });
      timeout = setTimeout(() => finish(), Math.max(3000, durationMs));
    } catch (error: any) {
      finish(new Error(error?.message || 'Could not start Bluetooth scan.'));
    }
  });
}
