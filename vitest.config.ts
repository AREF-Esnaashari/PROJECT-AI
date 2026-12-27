import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['server/**/*.test.ts', 'shared/**/*.test.ts', 'web/**/*.test.{ts,tsx}'],
    // worktreeهای موقت (مثلاً .tmp/ داخل web) نباید تست‌های تکراری وارد اجرا کنند.
    exclude: ['**/node_modules/**', '**/dist/**', '**/.tmp/**'],
    setupFiles: ['web/test/setup.ts'],
    restoreMocks: true,
    clearMocks: true,
  },
});
