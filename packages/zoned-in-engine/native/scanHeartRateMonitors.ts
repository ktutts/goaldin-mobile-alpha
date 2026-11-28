import {PermissionsAndroid,Platform} from 'react-native';
import {getBluetoothManager} from './bluetooth';
import type {ConnectedDevice} from '../core/deviceTypes';
const HR='0000180d-0000-1000-8000-00805f9b34fb';
let active=false;
// Native service filter, not a name guess. Actual measurement support is verified on connection.
export async function scanHeartRateMonitors(durationMs=8000):Promise<ConnectedDevice[]> {
 if(active)throw Error('A monitor scan is already running.'); active=true;
 try {
  if(Platform.OS==='android'){
   if(Number(Platform.Version)>=31){const permissions=[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT];const result=await PermissionsAndroid.requestMultiple(permissions);if(permissions.some(p=>result[p]!==PermissionsAndroid.RESULTS.GRANTED))throw Error('Allow nearby devices in Settings to find monitors.');}
   else if(await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION)!==PermissionsAndroid.RESULTS.GRANTED)throw Error('Bluetooth discovery permission is required.');
  }
  const manager=getBluetoothManager();
  if(await manager.state()!=='PoweredOn')throw Error('Turn Bluetooth on and allow Bluetooth access in Settings.');
  return await new Promise<ConnectedDevice[]>((resolve,reject)=>{
   const found=new Map<string,ConnectedDevice>();let closed=false;
   const finish=(err?:Error)=>{if(closed)return;closed=true;clearTimeout(timeout);try{void Promise.resolve(manager.stopDeviceScan()).catch(()=>{});}catch{}if(err)reject(err);else resolve(Array.from(found.values()));};
   const timeout=setTimeout(()=>finish(),durationMs);
   try {void Promise.resolve(manager.startDeviceScan([HR],null,(error,device)=>{if(closed)return;if(error){finish(Error(error.message));return;}if(!device)return;const advertised=(device.serviceUUIDs??[]).some(uuid=>uuid.toLowerCase()===HR||uuid.toLowerCase()==='180d');const old=found.get(device.id);if(old?.type==='heart_rate'&&!advertised)return;found.set(device.id,{id:device.id,name:device.name||device.localName||`HR monitor · ${device.id.slice(-5)}`,type:advertised?'heart_rate':'other',connected:false,supportedMetrics:advertised?['heart_rate_bpm']:[]});})).catch(e=>finish(Error(String(e))));}catch(e){finish(Error(String(e)));}
  });
 } finally {active=false;}
}
