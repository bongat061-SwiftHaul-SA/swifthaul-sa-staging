#!/usr/bin/env node
'use strict';

// Legacy compatibility guard for the current Customer booking selector.
// This test protects existing submitted values and published tariffs while
// the canonical Bakkie/Van and truck-size migration is designed separately.
// It deliberately does NOT claim that dispatch categories are already distinct.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'customer.html'), 'utf8');
const dispatch = fs.readFileSync(path.join(root, 'supabase', 'functions', 'dispatch-offers', 'index.ts'), 'utf8');

function vehicleInput(value) {
  const escaped = value.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&');
  const match = html.match(new RegExp('<input[^>]*name="vehicle"[^>]*value="' + escaped + '"[^>]*>'));
  assert.ok(match, 'Customer selector must preserve vehicle value: ' + value);
  return match[0];
}

// Existing booking IDs must remain stable until an explicit compatibility migration.
for (const value of ['motorbike', 'light_commercial', 'closed_truck', 'freight_truck']) {
  vehicleInput(value);
}

// Current published tariff rows: do not silently change prices in a UI-only fix.
for (const row of [
  '<td>Motorbike</td><td>R49.00</td><td>R8.00</td>',
  '<td>Van</td><td>R249.00</td><td>R18.00</td>',
  '<td>4-Ton Truck</td><td>R599.00</td><td>R25.00</td>',
  '<td>8-Ton Truck</td><td colspan="2">Unavailable</td>',
]) {
  assert.ok(html.includes(row), 'Published tariff row missing or changed: ' + row);
}
assert.ok(html.includes('The R60 SwiftHaul platform fee is added separately.'), 'Separate R60 platform fee must remain disclosed.');

// Preserve evidence of the current legacy dispatch aliases so a future change
// has to update this compatibility test and the documented migration together.
assert.ok(dispatch.includes('if(v.includes("bakkie")||v.includes("van")||v.includes("panel"))return "bakkie/panel van";'),
  'Legacy Bakkie/Van dispatch alias changed; review canonical category migration.');
assert.ok(dispatch.includes('if(v.includes("truck")||v.includes("ton"))return "truck";'),
  'Legacy truck dispatch alias changed; review canonical truck-size migration.');

console.log('Customer vehicle legacy IDs and published tariff compatibility checks passed.');
console.log('NOTE: Bakkie/Van and 4-ton/8-ton dispatch categories remain a separate migration requirement.');
