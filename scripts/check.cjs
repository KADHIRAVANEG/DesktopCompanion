const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
function check(dir) {
  for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'electron-release', '.git', 'test-results', 'playwright-report'].includes(file.name)) continue;
    const full = path.join(dir, file.name);
    if (file.isDirectory()) check(full);
    else if (/\.(?:js|mjs|cjs)$/.test(file.name)) execFileSync(process.execPath, ['--check', full], { stdio: 'inherit' });
  }
}
check('.');
