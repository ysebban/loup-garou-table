import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';

/** Première adresse IPv4 du réseau local, pour que les téléphones n'ouvrent pas « localhost ». */
function lanAddress(): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const address of list ?? []) if (address.family === 'IPv4' && !address.internal) return address.address;
  }
  return 'localhost';
}

export interface Origin { host: string; secure: boolean; port: number; publicUrl: string | null }

/** Adresse vue par les téléphones : PUBLIC_URL, sinon l'hôte utilisé par la tablette, sinon l'adresse locale. */
export function baseUrl({ host, secure, port, publicUrl }: Origin): string {
  if (publicUrl) return publicUrl.replace(/\/+$/, '');
  const scheme = secure ? 'https' : 'http';
  if (host && !/^(localhost|127\.|\[::1\])/.test(host)) return `${scheme}://${host}`;
  return `${scheme}://${lanAddress()}:${port}`;
}

export async function invitation(base: string, code: string): Promise<{ joinUrl: string; qr: string }> {
  const joinUrl = `${base}/join?code=${code}`;
  const qr = await QRCode.toDataURL(joinUrl, {
    errorCorrectionLevel: 'M', margin: 2, scale: 8, color: { dark: '#0b0b0cff', light: '#f3efe6ff' },
  });
  return { joinUrl, qr };
}
