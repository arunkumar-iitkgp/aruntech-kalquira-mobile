/**
 * Unit-test configuration for the Expo app.
 *
 * Tests live beside the code they cover as `*.test.ts`/`*.test.tsx`. The
 * `jest-expo` preset provides the React Native, Expo and Babel transforms, so a
 * test can import the same TypeScript modules the app does.
 */
module.exports = {
  preset: 'jest-expo',
  testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  clearMocks: true,
  collectCoverageFrom: [
    'src/lib/billing/catalog.ts',
    'src/lib/monitoring.ts',
    'src/lib/storageKeys.ts',
  ],
};
