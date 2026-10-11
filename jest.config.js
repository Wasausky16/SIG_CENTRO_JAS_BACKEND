/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  rootDir: '.',
  roots: ['<rootDir>/test'],
  testRegex: '.*[.]spec[.]ts$',
  setupFiles: ['<rootDir>/test/setup-env.ts']
}
