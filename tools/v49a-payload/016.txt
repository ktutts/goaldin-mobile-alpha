// RN JS engines do not consistently expose atob. Decode the tiny BLE payload
// without depending on Node Buffer or introducing another native dependency.
export function decodeHeartRateMeasurement(base64: string): number | null {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = base64.replace(/=+$/, '').trim();
  if (!clean || /[^A-Za-z0-9+/]/.test(clean)) return null;
  const bytes: number[] = [];
  let bits = 0;
  let accumulated = 0;
  for (const char of clean) {
    const value = alphabet.indexOf(char);
    if (value < 0) return null;
    accumulated = (accumulated << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((accumulated >> bits) & 0xff);
    }
  }
  if (bytes.length < 2) return null;
  const wide = (bytes[0] & 1) === 1;
  if (wide && bytes.length < 3) return null;
  const bpm = wide ? bytes[1] | (bytes[2] << 8) : bytes[1];
  return bpm >= 25 && bpm <= 250 ? bpm : null;
}

