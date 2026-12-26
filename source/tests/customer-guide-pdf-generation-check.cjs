'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'swifthaul-customer-guide-'));
try {
  const run = spawnSync(process.execPath, [path.join(root, 'scripts/generate-customer-guide-pdf.cjs'), temp], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr || run.stdout || 'Customer Guide PDF generator failed.');
  const file = path.join(temp, 'customer-guide.pdf');
  assertFile(file);
  const pdf = fs.readFileSync(file);
  const text = pdf.toString('latin1');
  if (!text.startsWith('%PDF-1.4')) throw new Error('Customer Guide PDF signature is invalid.');
  if (!text.includes('%%EOF')) throw new Error('Customer Guide PDF is missing its EOF marker.');
  if ((text.match(/\/Type \/Page\b/g) || []).length !== 2) throw new Error('Customer Guide must contain exactly two A4 pages.');
  for (const phrase of ['BEFORE BOOKING','DURING DELIVERY','AT HANDOVER','AFTER DELIVERY','NEED HELP?','Draft for legal review']) {
    if (!text.includes(phrase)) throw new Error('Customer Guide PDF is missing: ' + phrase);
  }
  console.log('Customer Guide PDF generation checks passed (versioned, two-page PDF).');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
function assertFile(file) {
  if (!fs.existsSync(file)) throw new Error('Customer Guide PDF was not generated.');
  if (fs.statSync(file).size < 1200) throw new Error('Customer Guide PDF is unexpectedly small.');
}
