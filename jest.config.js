/** @type {import('jest').Config} */
const integration = process.env.INTEGRATION_TESTS === 'true'
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testTimeout: 20000,
  rootDir: '.',
  roots: [integration ? '<rootDir>/test/integration' : '<rootDir>/test'],
  testRegex: '.*[.]spec[.]ts$',
  testPathIgnorePatterns: integration ? ['/node_modules/'] : ['/node_modules/', '/test/integration/'],
  setupFiles: [integration ? '<rootDir>/test/integration/setup-env.ts' : '<rootDir>/test/setup-env.ts']
}
