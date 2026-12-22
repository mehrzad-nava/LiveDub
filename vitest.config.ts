import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], test: { environment: 'jsdom', setupFiles: ['client/src/test/setup.ts'], include: ['client/src/**/*.test.{ts,tsx}', 'server/test/**/*.test.ts', 'shared/**/*.test.ts'], restoreMocks: true } });
