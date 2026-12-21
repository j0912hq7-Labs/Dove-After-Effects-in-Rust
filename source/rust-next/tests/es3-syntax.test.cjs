'use strict';
// Every ExtendScript file parses as ES3, reserved words included. AE's ExtendScript refuses a property named `native`
// ("非法使用保留字": 2.8.5's first real-AE start, 2026-10-24 — the engine did not load at all), and Node runs the same
// code in the mock tests without a word. The parser is the acorn Node carries inside (node --expose-internals), so
// nothing has to be installed; this file re-runs itself under that flag.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const DOVE = path.resolve(__dirname, '../Dove'), JSX = path.join(DOVE, 'jsx');
// every .jsx, and the panel scripts the engine evaluates too (the ones bootstrap.jsx names)
const shared = [...new Set(fs.readFileSync(path.join(JSX, 'bootstrap.jsx'), 'utf8').match(/'[\w/-]+\.js'/g).map(s => s.slice(1, -1)))];
const files = fs.readdirSync(JSX).filter(n => n.endsWith('.jsx')).map(n => path.join(JSX, n)).concat(shared.map(f => path.join(DOVE, f)));

// Acorn accepts an unescaped / inside a regex character class. AE 26.2's
// ExtendScript lexer ends the literal there and reports "Expected )" instead.
function inspectSource(source, label) {
  const a = require('internal/deps/acorn/acorn/dist/acorn'), out = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    // ExtendScript may group an unparenthesized ternary to the left.
    // A negative coefficient from its first arm then becomes a truthy test.
    if (node.type === 'ConditionalExpression') {
      for (const part of ['test', 'consequent', 'alternate']) {
        if (node[part].type === 'ConditionalExpression') {
          out.push(label + ':' + node.loc.start.line + ': group nested ternary expressions explicitly for ExtendScript');
        }
      }
    }
    if (node.regex) {
      const pattern = node.regex.pattern;
      for (let i = 0; i < pattern.length; i++) {
        if (pattern[i] === '\\') i++;
        else if (pattern[i] === '/') {
          out.push(label + ':' + node.loc.start.line + ': unescaped slash in regex literal is incompatible with ExtendScript');
          break;
        }
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'loc') continue;
      const value = node[key];
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') visit(value);
    }
  }
  try { visit(a.parse(source, {ecmaVersion:3, allowReserved:'never', allowHashBang:false, locations:true, preserveParens:true})); }
  catch (e) { out.push(label + ': ' + e.message); }
  return out;
}

function parseSources(sources) {
  const code = 'const inspectSource = ' + inspectSource.toString() + ';' +
    'process.stdout.write(JSON.stringify(JSON.parse(require("fs").readFileSync(0, "utf8")).flatMap(s => inspectSource(s.source, s.label))));';
  const r = cp.spawnSync(process.execPath, ['--expose-internals', '-e', code], {encoding:'utf8', input:JSON.stringify(sources)});
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

function parseAll() {
  return parseSources(files.map(f => ({source:fs.readFileSync(f, 'utf8'), label:path.basename(f)})));
}

test('the engine files exist', () => {
  assert.ok(files.length >= 8, files.join(', '));
  assert.ok(shared.includes('jsx/vendor/json2.js') && shared.includes('js/curve-model.js'), shared.join(', '));
  for (const f of files) assert.ok(fs.existsSync(f), f);
});
test('every ExtendScript file parses as ES3 with reserved words refused (as AE does)', () => {
  assert.deepEqual(parseAll(), []);
});
test('the check itself refuses what AE refused (a property named native)', () => {
  const r = cp.spawnSync(process.execPath, ['--expose-internals', '-e',
    "const a = require('internal/deps/acorn/acorn/dist/acorn'); try { a.parse('var o = {native:0}; o.native++;', {ecmaVersion:3, allowReserved:'never'}); console.log('parsed'); } catch (e) { console.log('refused'); }"], {encoding:'utf8'});
  assert.equal(r.stdout.trim(), 'refused');
});

test('the check rejects unescaped regex delimiters inside character classes while allowing escaped delimiters', () => {
  assert.match(parseSources([{label:'bad', source:String.raw`var r = /(^|[\\/])\.\.([\\/]|$)/;`}])[0], /unescaped slash/);
  assert.deepEqual(parseSources([{label:'good', source:String.raw`var r = /(^|[\/\\])\.\.([\/\\]|$)/;`}]), []);
});

test('a nested conditional must have an explicit group in ExtendScript', () => {
  const bad = ['j===1?-100:j===2*k?100:0', 'flag?a?b:c:d', 'first?3:second?2:0'];
  const good = ['j===1?-100:(j===2*k?100:0)', 'flag?(a?b:c):d', '(a?b:c)?d:e',
    'condition?fn(a?b:c):d', 'first?3:(second?2:0)', 'var text="p?x:q?y:z"'];
  const findings = parseSources(bad.map((source, i) => ({label:'bad'+i, source})));
  assert.equal(findings.length, bad.length);
  for (const line of findings) assert.match(line, /group nested ternary/);
  assert.deepEqual(parseSources(good.map((source, i) => ({label:'good'+i, source}))), []);
});
