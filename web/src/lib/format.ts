const INVALID = '—';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'] as const;

const tomanFormatter = new Intl.NumberFormat('fa-IR');

const jalaliFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-arabext', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

export function formatToman(amount: number): string {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    return INVALID;
  }

  return `${tomanFormatter.format(amount + 0)} تومان`;
}

function parseIsoDate(isoDate: string): Date | null {
  if (typeof isoDate !== 'string') {
    return null;
  }

  const match = ISO_DATE_PATTERN.exec(isoDate);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);

  // setUTCFullYear, unlike Date.UTC, does not map years 0-99 to 1900-1999
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);

  // Date rolls overflow forward (2026-02-30 -> 2026-03-02), so compare back
  const isRealDate =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === monthIndex &&
    date.getUTCDate() === day;

  return isRealDate ? date : null;
}

export function formatJalaliDate(isoDate: string): string {
  const date = parseIsoDate(isoDate);
  if (!date) {
    return INVALID;
  }

  // Assemble from parts: order and era suffix of format() differ between ICU versions
  const parts = jalaliFormatter.formatToParts(date);
  const getPart = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  return `${getPart('day')} ${getPart('month')} ${getPart('year')}`;
}
