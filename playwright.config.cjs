const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests/electron', timeout: 60000, workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});
