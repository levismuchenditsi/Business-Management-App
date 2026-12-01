import type { AppSettings } from '../types/business';
import { formatNairobiDateTime, getNairobiTodayDate } from './format';

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function base64UrlEncode(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateSaltHex(byteLength = 16): string {
  const arr = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export async function hashPinWithSalt(pin: string, saltHex: string): Promise<string> {
  if (!isValidPinFormat(pin)) {
    throw new Error('PIN must be 4 to 6 digits.');
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Secure Web Crypto API is not available in this browser context.');
  }

  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    enc.encode(pin),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const saltBytes = hexToBytes(saltHex);
  const saltBuffer = saltBytes.buffer.slice(
    saltBytes.byteOffset,
    saltBytes.byteOffset + saltBytes.byteLength
  ) as ArrayBuffer;

  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return `pbkdf2-v1:${bytesToHex(new Uint8Array(derivedBits))}`;
}

export async function verifyPinAgainstHash(
  pin: string,
  saltHex: string | undefined,
  storedHash: string | undefined
): Promise<boolean> {
  if (!saltHex || !storedHash || !isValidPinFormat(pin)) {
    return false;
  }
  const computed = await hashPinWithSalt(pin, saltHex);
  return constantTimeEqual(computed, storedHash);
}

export async function isPlatformBiometricSupported(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.isSecureContext ||
      typeof window.PublicKeyCredential === 'undefined' ||
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
    ) {
      return false;
    }
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function registerLocalBiometricCredential(businessName: string): Promise<string> {
  const supported = await isPlatformBiometricSupported();
  if (!supported) {
    throw new Error('Biometric platform unlock is not supported on this device or browser.');
  }

  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);
  const userId = new Uint8Array(16);
  window.crypto.getRandomValues(userId);

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: businessName || 'My Business Manager',
        id: window.location.hostname,
      },
      user: {
        id: userId,
        name: 'owner@local-device',
        displayName: businessName || 'Business Owner',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60_000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Biometric registration was cancelled.');
  }
  return base64UrlEncode(credential.rawId);
}

export async function verifyLocalBiometricCredential(
  credentialIdBase64Url: string
): Promise<boolean> {
  const supported = await isPlatformBiometricSupported();
  if (!supported || !credentialIdBase64Url) return false;

  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);
  const rawIdBytes = base64UrlDecode(credentialIdBase64Url);
  const rawIdBuffer = rawIdBytes.buffer.slice(
    rawIdBytes.byteOffset,
    rawIdBytes.byteOffset + rawIdBytes.byteLength
  ) as ArrayBuffer;

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [
        {
          id: rawIdBuffer,
          type: 'public-key',
          transports: ['internal'],
        },
      ],
      userVerification: 'required',
      timeout: 60_000,
    },
  });

  return assertion !== null;
}

export interface BackupReminderStatus {
  reminderDays: number;
  lastBackupAt: string | null;
  lastBackupLabel: string;
  daysSinceBackup: number | null;
  shouldRemind: boolean;
}

export function computeBackupReminderStatus(
  settings: AppSettings,
  hasBusinessData: boolean,
  todayOverride?: string
): BackupReminderStatus {
  const reminderDays =
    typeof settings.backupReminderDays === 'number' && settings.backupReminderDays >= 0
      ? Math.floor(settings.backupReminderDays)
      : 7;

  const lastBackupAt = settings.lastBackupAt || null;
  const today = todayOverride || getNairobiTodayDate();

  if (!lastBackupAt) {
    return {
      reminderDays,
      lastBackupAt: null,
      lastBackupLabel: 'Never backed up',
      daysSinceBackup: null,
      shouldRemind: reminderDays > 0 && hasBusinessData,
    };
  }

  const lastDate = lastBackupAt.slice(0, 10);
  const todayMs = new Date(`${today}T12:00:00Z`).getTime();
  const lastMs = new Date(`${lastDate}T12:00:00Z`).getTime();
  const daysSinceBackup = Number.isFinite(todayMs - lastMs)
    ? Math.max(0, Math.round((todayMs - lastMs) / (24 * 60 * 60 * 1000)))
    : 0;

  return {
    reminderDays,
    lastBackupAt,
    lastBackupLabel: formatNairobiDateTime(lastBackupAt),
    daysSinceBackup,
    shouldRemind: reminderDays > 0 && hasBusinessData && daysSinceBackup >= reminderDays,
  };
}
