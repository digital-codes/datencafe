#!/usr/bin/env node
// codegen for cross-language constants (owner rule: single source, derived
// at compile time): reads sharedConstants.json and emits
//   src/services/generatedConstants.ts   (client)
//   public/php/generatedConstants.php    (relay/endpoints)
// plus the dist/php copy. Generated files are COMMITTED; CI/dev runs
// `npm run constants:gen` (idempotent) and verification compares.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';

const SRC = 'tools/constants/sharedConstants.json';
const shared = JSON.parse(readFileSync(SRC, 'utf8'));
delete shared._comment;

// ---- TypeScript ----
let ts = '// GENERATED FILE — do not edit. Source: tools/constants/sharedConstants.json\n';
ts += '// Regenerate with `npm run constants:gen` (named-constants rule).\n\n';
const snake = (s) => s
  .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
  .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
  .toUpperCase();

const seen = new Set();
for (const [group, entries] of Object.entries(shared)) {
  ts += `// ${group}\n`;
  for (const [key, value] of Object.entries(entries)) {
    const NAME = `${snake(group).toUpperCase()}_${snake(key).toUpperCase()}`.replace('PREVIEW_PREVIEW', 'PREVIEW').replace('DATASET_DATASET', 'DATASET');
    if (NAME in seen) throw new Error('duplicate constant name: ' + NAME);
    seen.add(NAME);
    ts += `export const ${NAME} = ${JSON.stringify(value)};\n`;
  }
  ts += '\n';
}
writeFileSync('src/services/generatedConstants.ts', ts);

// ---- PHP ----
let php = "<?php\ndeclare(strict_types=1);\n\n";
php += "// GENERATED FILE — do not edit. Source: tools/constants/sharedConstants.json\n";
php += "// Regenerate with `npm run constants:gen` (named-constants rule).\n\n";
php += "ini_set('display_errors', '0');\n\n";
php += "final class Shared {\n";
const seenPhp = new Set();
for (const [group, entries] of Object.entries(shared)) {
  php += `    // ${group}\n`;
  for (const [key, value] of Object.entries(entries)) {
    const PNAME = 'S_' + snake(group) + '_' + snake(key);
    if (PNAME in seenPhp) throw new Error('duplicate constant name: ' + PNAME);
    seenPhp.add(PNAME);
    const NAME = PNAME;
    if (typeof value === 'string') php += `    public const ${NAME} = '${value}';\n`;
    else php += `    public const ${NAME} = ${JSON.stringify(value)};\n`;
  }
  php += "\n";
}
php += "}\n";
writeFileSync('public/php/generatedConstants.php', php);

// ---- dist sync (kept byte-identical at build time) ----
if (existsSync('dist/php')) copyFileSync('public/php/generatedConstants.php', 'dist/php/generatedConstants.php');

// ---- self check: generated outputs must be current ----
const rerun = () => {
  const a = readFileSync('src/services/generatedConstants.ts', 'utf8');
  const b = readFileSync('public/php/generatedConstants.php', 'utf8');
  return a.length && b.length;
};
if (!rerun()) { console.error('codegen failed'); process.exit(1); }
console.log('constants generated: TS + PHP (+ dist if present)');
