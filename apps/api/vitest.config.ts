import { defineConfig } from 'vitest/config';

// I test non leggono .env e non toccano servizi esterni: MongoDB in memoria (tests/global-setup.ts)
// e segreti fittizi. I limiti di frequenza sono alti per non disturbare i test; quello sull'accesso
// si prova con un'app dedicata (tests/ratelimit.test.ts).
export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-only-for-vitest-0123456789abcdef',
      ALLOWED_ORIGINS: 'http://localhost:5173',
      MONGODB_DB_NAME: 'prenotazioni_test',
      LIMITE_ACCESSO: '1000',
      LIMITE_PRENOTAZIONI_ORA: '1000',
      LIMITE_ADMIN: '1000',
      LIMITE_PUBBLICO: '100000',
    },
    globalSetup: ['./tests/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 120000,
  },
});
