'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const androidBuild = fs.readFileSync(path.join(root, '..', '.github', 'workflows', 'build-staging-android-apks.yml'), 'utf8');
const downloadInstaller = fs.readFileSync(path.join(root, 'scripts', 'install-android-pdf-download-listener.py'), 'utf8');
for (const phrase of ['https://swifthaul-sa.co.za/', 'setDownloadListener', 'DownloadManager', 'Environment.DIRECTORY_DOWNLOADS']) {
  assert.ok(downloadInstaller.includes(phrase), 'Android PDF installer must include ' + phrase);
}
assert.ok(downloadInstaller.includes('allowed_prefix') && downloadInstaller.includes('startswith'), 'Android PDF installer must restrict downloads to an explicit URL prefix.');
assert.ok(androidBuild.includes('https://swifthaul-sa.co.za/customer/customer-guide/downloads/v1.0.0/'), 'Three-app APK workflow must retain the Customer Guide download allow-list.');
assert.ok(androidBuild.includes('https://swifthaul-sa.co.za/driver/learning-centre/downloads/v1.0.0/'), 'Three-app APK workflow must include the Driver Learning Centre download allow-list.');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'swifthaul-learning-pdfs-'));
try {
  const run = spawnSync(process.execPath, [path.join(root, 'scripts', 'generate-driver-learning-pdfs.cjs'), output], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr || run.stdout);
  const files = fs.readdirSync(output).filter((name) => name.endsWith('.pdf')).sort();
  assert.equal(files.length, 9, 'Expected one handbook and eight module PDFs');
  for (const name of files) {
    const bytes = fs.readFileSync(path.join(output, name));
    assert.equal(bytes.subarray(0, 8).toString('ascii'), '%PDF-1.4', name + ' must be a PDF');
    assert.ok(bytes.length > 900, name + ' should contain substantive content');
    assert.ok(bytes.subarray(-20).toString('ascii').includes('%%EOF'), name + ' must have a PDF EOF marker');
  }
  assert.ok(files.includes('driver-learning-handbook.pdf'));
  assert.ok(files.some((name) => name.includes('module-08-operations')));
  console.log('Driver Learning Centre PDF generation checks passed.');
} finally {
  fs.rmSync(output, { recursive: true, force: true });
}
