/* ==========================================================================
   Checks the calendar's events file with the same rules the calendar uses.

   Usage:  node scripts/validate-events.js [file]     (default: data/events.json)
   Exit code 1 if any event has an error. Events with errors are hidden from
   the public calendar until fixed, so a failed check means "go fix it".
   ========================================================================== */

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { validateData } from '../calendar/validate.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const file = process.argv[2] || 'data/events.json';
const inActions = Boolean(process.env.GITHUB_ACTIONS);

let data;
try {
  data = JSON.parse(await readFile(path.resolve(root, file), 'utf8'));
} catch (e) {
  console.error(`✗ ${file} couldn't be read as JSON: ${e.message}`);
  if (inActions) console.log(`::error file=${file}::Not valid JSON: ${e.message}`);
  process.exit(1);
}

const report = validateData(data);
for (const r of report.results) {
  const name = r.title ? `"${r.title}"` : (r.id || `event #${r.index + 1}`);
  const id = r.id && r.title ? ` (${r.id})` : '';
  for (const e of r.errors) {
    console.log(`✗ ${name}${id}: ${e.message}`);
    if (inActions) console.log(`::error file=${file}::${name}${id}: ${e.message}`);
  }
  for (const w of r.warnings) {
    console.log(`! ${name}${id}: ${w.message}`);
    if (inActions) console.log(`::warning file=${file}::${name}${id}: ${w.message}`);
  }
}

const count = Array.isArray(data.events) ? data.events.length : 0;
console.log(`\n${file}: ${count} events, ${report.errorCount} errors, ${report.warningCount} warnings.`);
if (report.errorCount) {
  console.log('Events with errors are hidden from the calendar until they are fixed.');
  process.exitCode = 1;
}
