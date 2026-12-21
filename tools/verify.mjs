/**
 * The one check command: tests, syntax, templates, stylelint.
 *
 *   npm run verify
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];

function run(label, cmd, args, opts = {}) {
  console.log(`\n── ${label}`);
  // npm and npx are .cmd files on Windows, so they need a shell; one command
  // string avoids Node's warning about unescaped shell args.
  const res = process.platform === 'win32'
    ? spawnSync([cmd, ...args].join(' '), { cwd: ROOT, stdio: 'inherit', shell: true, ...opts })
    : spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
  if (res.status !== 0) failures.push(label);
}

const walk = (dir, ext) => !fs.existsSync(dir) ? [] : fs.readdirSync(dir, { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name), ext)
    : e.name.endsWith(ext) ? [path.join(dir, e.name)] : []);

// 1. Tests.
run('npm test', 'npm', ['test']);

// 2. Syntax of every script and tool.
console.log('\n── node --check');
for (const file of [...walk(path.join(ROOT, 'scripts'), '.js'), ...walk(path.join(ROOT, 'tools'), '.mjs')]) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) { failures.push(`node --check ${path.relative(ROOT, file)}`); console.error(res.stderr); }
}

// 3. Templates, when Handlebars is installed.
console.log('\n── templates');
const templates = walk(path.join(ROOT, 'templates'), '.hbs');
let Handlebars = null;
try { Handlebars = createRequire(path.join(ROOT, 'package.json'))('handlebars'); } catch { /* not installed */ }
if (!Handlebars) console.log(`templates skipped: handlebars is not installed (${templates.length} files)`);
else {
  for (const file of templates) {
    try { Handlebars.precompile(fs.readFileSync(file, 'utf8')); } catch (e) {
      failures.push(`template ${path.relative(ROOT, file)}`); console.error(e.message);
    }
  }
  console.log(`${templates.length} templates compiled`);
}

// 4. Stylelint, with the nearest config at or above the repo; skipped if none.
function findConfig(dir) {
  for (let d = dir; ; d = path.dirname(d)) {
    for (const name of ['.stylelintrc.json', '.stylelintrc', 'stylelint.config.mjs', 'stylelint.config.js']) {
      if (fs.existsSync(path.join(d, name))) return path.join(d, name);
    }
    if (path.dirname(d) === d) return null;
  }
}
const styles = walk(path.join(ROOT, 'styles'), '.css');
const config = findConfig(ROOT);
if (!config || !styles.length) console.log('\n── stylelint skipped');
else run('stylelint', 'npx', ['--yes', 'stylelint@17', '--config', `"${config}"`, ...styles.map(f => `"${path.relative(ROOT, f)}"`)]);

if (failures.length) {
  console.error(`\nverify FAILED: ${failures.join(', ')}`);
  process.exit(1);
}
console.log('\nverify passed');
