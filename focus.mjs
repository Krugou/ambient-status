#!/usr/bin/env node
// focus "Refactor auth hook"   set the current task
// focus --next "Write tests"   set what comes after
// focus --done                 finish it and move the next task up
// focus                        print both
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseFocus } from './site/lib.js';

const dir = join(import.meta.dirname, 'local');
const file = join(dir, 'focus.txt');
let focus = { now: '', next: '' };
try { focus = parseFocus(readFileSync(file, 'utf8')); } catch { /* first run */ }

const [first, ...rest] = process.argv.slice(2);
const task = (parts) => parts.join(' ').replace(/\s+/g, ' ').trim();

if (first === '--done') focus = { now: focus.next, next: '' };
else if (first === '--next') {
  if (!focus.now) focus.now = task(rest);
  else focus.next = task(rest);
} else if (first?.startsWith('--')) {
  console.error('USAGE: focus "task" | focus --next "task" | focus --done');
  process.exit(1);
} else if (first) focus.now = task([first, ...rest]);

if (first) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, `${focus.now}\n${focus.next}\n`);
}
console.log(`NOW   ${focus.now || '-'}\nNEXT  ${focus.next || '-'}`);
