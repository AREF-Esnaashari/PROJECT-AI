import { describe } from 'node:test';
import { expect, it } from 'vitest';
import { formatJalaliDate, formatToman, toPersianDigits } from './format';
describe('test digital number', () => {
  it('digital number', () => {
    expect(toPersianDigits('2')).toBe('۲');
  });
  it('format toman', () => {
    // هر عددی باشد یه حرف تومان اضافه میشود تا ریال و تومان جدا شود و کاربر بتواند تشخیص دهد
    expect(formatToman(2)).toBe('۲ تومان');
    expect(formatToman(0)).toBe('۰ تومان');
    expect(formatToman(123450)).toBe('۱۲۳٬۴۵۰ تومان');
  });

  it('returns dash for invalid amount', () => {
    expect(formatToman(-1)).toBe('—');
    expect(formatToman(1.5)).toBe('—');
    expect(formatToman(NaN)).toBe('—');
    expect(formatToman(Infinity)).toBe('—');
  });
  it('format jalali date', () => {
    expect(formatJalaliDate('2026-12-26')).toBe('۵ دی ۱۴۰۵');
    expect(formatJalaliDate('2026-03-20')).toBe('۲۹ اسفند ۱۴۰۴');
    expect(formatJalaliDate('1405-10-05')).toBe('—');
  });

  it('returns dash for invalid date', () => {
    expect(formatJalaliDate('2026-02-30')).toBe('—');
    expect(formatJalaliDate('2026-1-5')).toBe('—');
    expect(formatJalaliDate('2026-12-26T00:00:00Z')).toBe('—');
    expect(formatJalaliDate('')).toBe('—');
  });

});

// همه تست ها پاس شدن و تنها ابهام فقط این test digital number' هست ولی درست کار میکند باز و بیلد هم تونستم بگیرم