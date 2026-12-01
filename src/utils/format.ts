const NAIROBI_TZ = 'Africa/Nairobi';

/**
 * Returns today's date in YYYY-MM-DD in Africa/Nairobi timezone.
 */
export function getNairobiTodayDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: NAIROBI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Returns current local date & time string (YYYY-MM-DDTHH:mm) in Africa/Nairobi
 * suitable for <input type="datetime-local" />.
 */
export function getNairobiDateTimeLocal(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: NAIROBI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

/**
 * Normalizes a YYYY-MM-DDTHH:mm Nairobi local value to ISO-8601 (+03:00).
 */
export function toNairobiIsoFromLocal(localValue: string): string {
  if (!localValue) return getNairobiTimestamp();
  const trimmed = localValue.trim();
  if (trimmed.includes('+')) return trimmed;
  if (trimmed.length === 16) return `${trimmed}:00+03:00`;
  return `${trimmed}+03:00`;
}

/**
 * Extracts YYYY-MM-DD from a datetime string.
 */
export function extractDatePart(dateTimeStr: string): string {
  if (!dateTimeStr) return getNairobiTodayDate();
  return dateTimeStr.slice(0, 10);
}

/**
 * Extracts YYYY-MM-DDTHH:mm for <input type="datetime-local" />.
 */
export function extractDateTimeLocalPart(dateTimeStr: string): string {
  if (!dateTimeStr) return getNairobiDateTimeLocal();
  return dateTimeStr.slice(0, 16);
}

/**
 * Returns an ISO-8601 timestamp string anchored in Africa/Nairobi (+03:00).
 */
export function getNairobiTimestamp(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: NAIROBI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}:${get('second')}+03:00`;
}

/**
 * Formats a YYYY-MM-DD string cleanly for Kenyan business display.
 */
export function formatNairobiDate(dateStr: string): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: NAIROBI_TZ,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

/**
 * Formats an ISO timestamp in Africa/Nairobi EAT.
 */
export function formatNairobiDateTime(isoStr: string): string {
  if (!isoStr) return '—';
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return isoStr;
  return new Intl.DateTimeFormat('en-KE', {
    timeZone: NAIROBI_TZ,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Compresses an uploaded image file locally in the browser into a compact
 * data URL so it can be persisted offline inside IndexedDB and JSON backups.
 */
export function compressImageToDataUrl(file: File, maxDimension = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
