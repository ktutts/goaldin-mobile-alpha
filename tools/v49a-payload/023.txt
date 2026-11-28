import type { BleManager, Subscription } from 'react-native-ble-plx';

/** Standard Bluetooth SIG Heart Rate Measurement (service 180D, characteristic 2A37). */
const HR_SERVICE = '180D';
const HR_MEASUREMENT = '2A37';

import {decodeHeartRateMeasurement} from '../core/heartRateMeasurement';
export {decodeHeartRateMeasurement} from '../core/heartRateMeasurement';

export type HRConnection = { disconnect: () => Promise<void> };

/** Connect only after an explicit user tap selecting a discovered device. */
export async function connectHeartRateDevice(
  manager: BleManager,
  deviceId: string,
  onBpm: (bpm: number) => void,
  onLost: (message: string) => void,
): Promise<HRConnection> {
  const device = await manager.connectToDevice(deviceId, {autoConnect: false, timeout: 12000});
  let measurementSub: Subscription | null = null;
  let disconnectedSub: Subscription | null = null;
  try {
    await device.discoverAllServicesAndCharacteristics();
    const services = await device.services();
    const hasHeartRate = services.some((service) =>
      service.uuid.toLowerCase() === HR_SERVICE.toLowerCase() ||
      service.uuid.toLowerCase().startsWith('0000180d-'));
    if (!hasHeartRate) throw new Error('This device does not provide Bluetooth LE Heart Rate (180D). Original Garmin Instinct watches broadcast heart rate over ANT+ only; a Bluetooth name in the scan does not mean live BPM is available. Instinct 2+ and compatible BLE HR straps can work.');
    measurementSub = device.monitorCharacteristicForService(
      HR_SERVICE, HR_MEASUREMENT,
      (error, characteristic) => {
        if (error) {onLost(error.message); return;}
        if (!characteristic?.value) return;
        const bpm = decodeHeartRateMeasurement(characteristic.value);
        if (bpm !== null) onBpm(bpm);
      },
    );
    disconnectedSub = manager.onDeviceDisconnected(device.id, (error) => {
      onLost(error?.message ?? 'Heart-rate monitor disconnected.');
    });
  } catch (error) {
    measurementSub?.remove();
    disconnectedSub?.remove();
    await manager.cancelDeviceConnection(device.id).catch(() => {});
    throw error;
  }
  let closed = false;
  return {
    disconnect: async () => {
      if (closed) return;
      closed = true;
      measurementSub?.remove();
      disconnectedSub?.remove();
      await manager.cancelDeviceConnection(device.id).catch(() => {});
    },
  };
}
