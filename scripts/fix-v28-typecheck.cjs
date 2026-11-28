#!/usr/bin/env node
// GOAL'D IN V28 — additive TypeScript configuration repair.
// Keeps Expo's node TypeScript compiler away from Supabase Deno Edge Functions.
// Does not install dependencies, delete files, or deploy functions.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const configPath = path.join(root, 'tsconfig.json');
const pkgPath = path.join(root, 'package.json');
if (!fs.existsSync(pkgPath) || !fs.existsSync(configPath)) {
  console.error('Run from the GOAL\'D IN Expo project with package.json and tsconfig.json.');
  process.exit(1);
}

// If the V28 Edge Function was accidentally pasted to supabase/plus-access,
// make a safe copy in the official Supabase location without overwriting anything.
const wrong = path.join(root, 'supabase', 'plus-access');
const right = path.join(root, 'supabase', 'functions', 'plus-access');
let copied = 0;
for (const name of ['index.ts', 'policy.ts']) {
  const from = path.join(wrong, name);
  const to = path.join(right, name);
  if (fs.existsSync(from) && !fs.existsSync(to)) {
    fs.mkdirSync(right, {recursive: true});
    fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
    copied++;
    console.log(`Copied misplaced ${name} into supabase/functions/plus-access/`);
  }
  if (fs.existsSync(from) && fs.existsSync(to) && fs.readFileSync(from, 'utf8') !== fs.readFileSync(to, 'utf8')) {
    console.warn(`WARNING: supabase/plus-access/${name} differs from supabase/functions/plus-access/${name}. Review before deploying.`);
  }
}
if (!fs.existsSync(path.join(right, 'index.ts'))) {
  console.warn('WARNING: plus-access/index.ts is missing under supabase/functions. Copy it from the original V28 ZIP before deployment.');
}

const before = fs.readFileSync(configPath, 'utf8');
const parsed = ts.parseConfigFileTextToJson(configPath, before);
if (parsed.error || !parsed.config || typeof parsed.config !== 'object') {
  throw new Error('tsconfig.json has a parsing error; no changes made.');
}
const ast = ts.parseJsonText(configPath, before);
const object = ast.statements[0]?.expression;
if (!object || !ts.isObjectLiteralExpression(object)) throw new Error('tsconfig.json root is not a JSON object.');
const excludeProp = object.properties.find(p => ts.isPropertyAssignment(p) && p.name.getText(ast).replace(/^['\"]|['\"]$/g, '') === 'exclude');
let after = before;
const wanted = ['supabase/functions', 'supabase/plus-access'];
const current = parsed.config.exclude;
if (current !== undefined && (!Array.isArray(current) || current.some(x => typeof x !== 'string'))) {
  throw new Error('Existing tsconfig exclude is not a string array; no changes made.');
}
const existing = current ?? [];
const missing = wanted.filter(x => !existing.some(e => e === x || e === 'supabase' || e === 'supabase/**'));
if (missing.length > 0) {
  if (excludeProp) {
    const initializer = excludeProp.initializer;
    if (!ts.isArrayLiteralExpression(initializer)) throw new Error('exclude is not a JSON array; no changes made.');
    const start = initializer.getStart(ast), end = initializer.end;
    after = before.slice(0, start) + JSON.stringify([...existing, ...missing]) + before.slice(end);
  } else {
    const last = before.lastIndexOf('}');
    if (last < 0) throw new Error('Cannot locate tsconfig closing brace.');
    const pre = before.slice(0, last);
    const comma = pre.trimEnd().endsWith('{') || pre.trimEnd().endsWith(',') ? '' : ',';
    after = pre + `${comma}\n  "exclude": ${JSON.stringify(['node_modules', ...missing])}\n` + before.slice(last);
  }
  const check = ts.parseConfigFileTextToJson(configPath, after);
  if (check.error || !Array.isArray(check.config.exclude)) throw new Error('Updated tsconfig did not validate; nothing written.');
  const backup = configPath + '.v28-tsfix.bak';
  if (!fs.existsSync(backup)) fs.writeFileSync(backup, before);
  fs.writeFileSync(configPath, after);
  console.log('Updated tsconfig.json exclusions for Supabase Edge Functions. Backup: tsconfig.json.v28-tsfix.bak');
} else {
  console.log('tsconfig.json already excludes the Supabase Deno files; no changes necessary.');
}
if (!copied && fs.existsSync(path.join(wrong, 'index.ts'))) {
  console.log('A duplicate supabase/plus-access folder remains. After verifying the correct supabase/functions/plus-access copy, remove the duplicate manually.');
}
console.log('Next: npx.cmd expo install react-native-purchases  (if not installed yet)');
console.log('Then: npx.cmd tsc --noEmit');
