export const toHex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes as ArrayBuffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export const base64Url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const randomToken = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));

export const digest = (algorithm: 'SHA-1' | 'SHA-256', data: string | BufferSource) =>
  crypto.subtle.digest(algorithm, typeof data === 'string' ? new TextEncoder().encode(data) : data);

export function toBase64(text: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const secretKey = async (secret: string) => crypto.subtle.importKey('raw', await digest('SHA-256', `google-drive:${secret}`), 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function encrypt(text: string, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await secretKey(secret), new TextEncoder().encode(text));
  return `${toHex(iv)}.${toHex(data)}`;
}

export async function decrypt(value: string, secret: string) {
  const [iv, data] = value.split('.').map((part) => Uint8Array.from(part.match(/../g) ?? [], (pair) => parseInt(pair, 16)));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv! }, await secretKey(secret), data!));
}
