import { describe, expect, it } from 'vitest';
import { formatJalaliDate, formatToman, toPersianDigits } from './format';

describe('test digital number', () => {
  it('converts digits to Persian', () => {
    expect(toPersianDigits('2')).toBe('۲');
    expect(toPersianDigits('1234567890')).toBe('۱۲۳۴۵۶۷۸۹۰');
<<<<<<< HEAD
        expect(toPersianDigits('PF-0001')).toBe('PF-۰۰۰۱');
    expect(toPersianDigits('12345')).toBe('۱۲۳۴۵');
    expect(toPersianDigits('-123.45')).toBe('-۱۲۳.۴۵');
    expect(toPersianDigits('')).toBe('');
    expect(toPersianDigits('۱۲۳۴۵')).toBe('۱۲۳۴۵');
    expect(toPersianDigits('١٢٣٤٥')).toBe('١٢٣٤٥');

=======
>>>>>>> dc3b9669dfda0e01d6a73c34018e103849fd0611
  });

  it('formats toman amounts', () => {
    expect(formatToman(2)).toBe('۲ تومان');
    expect(formatToman(0)).toBe('۰ تومان');
    expect(formatToman(123450)).toBe('۱۲۳٬۴۵۰ تومان');
    expect(formatToman(1234567890)).toBe('۱٬۲۳۴٬۵۶۷٬۸۹۰ تومان');
    expect(formatToman(Number.MAX_SAFE_INTEGER)).not.toBe('—');
  });

  it('returns dash for invalid amounts', () => {
    expect(formatToman(-1)).toBe('—');
    expect(formatToman(1.5)).toBe('—');
    expect(formatToman(NaN)).toBe('—');
    expect(formatToman(Infinity)).toBe('—');
    expect(formatToman(Number.MAX_SAFE_INTEGER + 1)).toBe('—');
    expect(formatToman('123' as unknown as number)).toBe('—');
  });

  it('formats Gregorian dates as Jalali dates', () => {
    expect(formatJalaliDate('2026-12-26')).toBe('۵ دی ۱۴۰۵');
    expect(formatJalaliDate('2026-03-20')).toBe('۲۹ اسفند ۱۴۰۴');
    expect(formatJalaliDate('2026-03-21')).toBe('۱ فروردین ۱۴۰۵');
    expect(formatJalaliDate('2024-02-29')).toBe('۱۰ اسفند ۱۴۰۲');
  });

  it('rejects dates outside the supported year range', () => {
    expect(formatJalaliDate('1405-10-05')).toBe('—');
    expect(formatJalaliDate('1899-12-31')).toBe('—');
    expect(formatJalaliDate('2101-01-01')).toBe('—');
  });

  it('accepts boundary years', () => {
    expect(formatJalaliDate('1900-01-01')).not.toBe('—');
    expect(formatJalaliDate('2100-12-31')).not.toBe('—');
  });

  it('returns dash for invalid dates', () => {
    expect(formatJalaliDate('2026-02-30')).toBe('—');
    expect(formatJalaliDate('2026-13-01')).toBe('—');
    expect(formatJalaliDate('2026-1-5')).toBe('—');
    expect(formatJalaliDate('2026-12-26T00:00:00Z')).toBe('—');
    expect(formatJalaliDate('')).toBe('—');
  });
});
