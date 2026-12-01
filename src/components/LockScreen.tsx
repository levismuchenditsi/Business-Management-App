import React, { useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock, ShieldCheck } from 'lucide-react';
import {
  isPlatformBiometricSupported,
  verifyLocalBiometricCredential,
  verifyPinAgainstHash,
} from '../utils/security';

interface LockScreenProps {
  businessName: string;
  pinHash?: string;
  pinSalt?: string;
  pinLength?: number;
  biometricEnabled?: boolean;
  biometricCredentialId?: string;
  onUnlocked: () => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({
  businessName,
  pinHash,
  pinSalt,
  pinLength = 4,
  biometricEnabled,
  biometricCredentialId,
  onUnlocked,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [biometricSupported, setBiometricSupported] = useState(false);

  useEffect(() => {
    void isPlatformBiometricSupported().then((ok) => setBiometricSupported(ok));
  }, []);

  useEffect(() => {
    if (!lockoutUntil) {
      setCooldownLeft(0);
      return;
    }
    const tick = () => {
      const remaining = Math.ceil((lockoutUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setLockoutUntil(null);
        setCooldownLeft(0);
        setFailedAttempts(0);
      } else {
        setCooldownLeft(remaining);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [lockoutUntil]);

  const submitPin = async (candidate: string) => {
    if (lockoutUntil && Date.now() < lockoutUntil) return;
    if (candidate.length < 4 || candidate.length > 6) {
      setError('Enter your 4 to 6 digit PIN.');
      return;
    }

    setVerifying(true);
    setError(null);
    try {
      const ok = await verifyPinAgainstHash(candidate, pinSalt, pinHash);
      if (ok) {
        setPin('');
        setFailedAttempts(0);
        onUnlocked();
      } else {
        const nextFailed = failedAttempts + 1;
        setFailedAttempts(nextFailed);
        setPin('');
        if (nextFailed >= 5) {
          setLockoutUntil(Date.now() + 30_000);
          setError('Too many incorrect PIN attempts. Wait 30 seconds before trying again.');
        } else {
          setError('Incorrect PIN. Please try again.');
        }
      }
    } finally {
      setVerifying(false);
    }
  };

  const appendDigit = (digit: string) => {
    if (verifying || (lockoutUntil && Date.now() < lockoutUntil)) return;
    if (pin.length >= 6) return;
    const next = pin + digit;
    setPin(next);
    setError(null);
    if (pinLength >= 4 && pinLength <= 6 && next.length === pinLength) {
      void submitPin(next);
    }
  };

  const removeDigit = () => {
    if (verifying) return;
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        removeDigit();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void submitPin(pin);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleBiometricUnlock = async () => {
    if (!biometricCredentialId) return;
    setVerifying(true);
    setError(null);
    try {
      const ok = await verifyLocalBiometricCredential(biometricCredentialId);
      if (ok) {
        onUnlocked();
      } else {
        setError('Biometric verification did not complete. Enter your PIN instead.');
      }
    } catch {
      setError('Biometric unlock cancelled or unavailable. Enter your PIN instead.');
    } finally {
      setVerifying(false);
    }
  };

  const showBiometrics = Boolean(biometricEnabled && biometricCredentialId && biometricSupported);
  const dotCount = Math.max(pinLength, pin.length, 4);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Application lock screen"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B1528] p-4 text-white"
    >
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#111E36] p-6 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold tracking-tight text-white">{businessName}</h1>
          <p className="text-xs text-slate-300">
            Enter your {pinLength}-digit PIN to unlock local records
          </p>
        </div>

        {/* Masked PIN Dots */}
        <div className="flex items-center justify-center gap-3 py-1" aria-live="polite">
          {Array.from({ length: dotCount }).map((_, idx) => {
            const filled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`h-3.5 w-3.5 rounded-full border transition ${
                  filled
                    ? 'border-emerald-400 bg-emerald-400 scale-110'
                    : 'border-slate-500 bg-transparent'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <div className="rounded-xl border border-red-400/30 bg-red-500/15 px-3.5 py-2.5 text-center text-xs font-medium text-red-200">
            {cooldownLeft > 0
              ? `Too many attempts. Try again in ${cooldownLeft}s.`
              : error}
          </div>
        )}

        {/* Touch Keypad */}
        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={verifying || cooldownLeft > 0}
              onClick={() => appendDigit(digit)}
              className="flex min-h-[52px] items-center justify-center rounded-2xl border border-white/10 bg-white/5 font-mono text-lg font-bold text-white transition hover:bg-white/10 active:scale-95 disabled:opacity-40"
            >
              {digit}
            </button>
          ))}

          <button
            type="button"
            disabled={verifying || pin.length === 0}
            onClick={removeDigit}
            aria-label="Delete last digit"
            className="flex min-h-[52px] items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 active:scale-95 disabled:opacity-40"
          >
            <Delete className="h-5 w-5" />
          </button>

          <button
            type="button"
            disabled={verifying || cooldownLeft > 0}
            onClick={() => appendDigit('0')}
            className="flex min-h-[52px] items-center justify-center rounded-2xl border border-white/10 bg-white/5 font-mono text-lg font-bold text-white transition hover:bg-white/10 active:scale-95 disabled:opacity-40"
          >
            0
          </button>

          <button
            type="button"
            disabled={verifying || pin.length < 4 || cooldownLeft > 0}
            onClick={() => void submitPin(pin)}
            aria-label="Unlock with PIN"
            className="flex min-h-[52px] items-center justify-center rounded-2xl bg-emerald-600 text-xs font-semibold text-white transition hover:bg-emerald-500 active:scale-95 disabled:opacity-40"
          >
            Unlock
          </button>
        </div>

        {showBiometrics && (
          <button
            type="button"
            disabled={verifying}
            onClick={() => void handleBiometricUnlock()}
            className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <Fingerprint className="h-4 w-4" />
            <span>Unlock with Biometrics</span>
          </button>
        )}

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>Protected offline on your device</span>
        </div>
      </div>
    </div>
  );
};
