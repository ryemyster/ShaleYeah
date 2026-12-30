// The rules for documents that ACCESSIBILITY.md promises. Each one matters to people who listen to a page or move
// through it by its headings and links.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(import.meta.dirname, '../..');
const files = execFileSync('git', ['ls-files', '*.md'], { cwd: root, encoding: 'utf8' }).split('\n').filter((file) => file && !file.includes('/fixtures/'));
/** The text of a document without its code, where `#` is a comment and `[here]` a list. */
const proseOf = (text) => text.replace(/^( *)(`{3,}|~{3,})[\s\S]*?^\1\2`*~*\s*$/gm, '').replace(/`[^`\n]*`/g, '');
const documents = files.map((file) => ({ file, prose: proseOf(readFileSync(path.join(root, file), 'utf8')) }));

const missingAlternatives = (prose) => [...prose.matchAll(/!\[\s*\]\([^)]*\)|<img(?![^>]*\balt=)[^>]*>/g)].map(([image]) => image);
const vagueLinks = (prose) => [...prose.matchAll(/(?<!!)\[(?:here|click here|this|link|more|read more)\]\([^)]*\)/gi)].map(([link]) => link);
function skippedLevels(prose) {
  const levels = [...prose.matchAll(/^(#{1,6}) (.*)$/gm)].map(([, marks, title]) => ({ level: marks.length, title }));
  return levels.filter(({ level }, index) => index > 0 && level > levels[index - 1].level + 1).map(({ title }) => title);
}

for (const [rule, find, wrong, right] of [
  ['an image has a text that says what it shows', missingAlternatives, '![](a.png) <img src="b.png">', '![Map of the wells](a.png) <img src="b.png" alt="Map">'],
  ['a link says where it leads', vagueLinks, 'Read it [here](a.md). [More](b.md)', 'Read the [review guide](a.md). `[here](x)`'],
  ['no heading skips a level', skippedLevels, '# A\n### C', '# A\n## B\n### C\n```sh\n#### a comment\n```\n## D'],
]) {
  test(`${rule}: the check finds a mistake, and lets the right form pass`, () => {
    assert.ok(find(proseOf(wrong)).length > 0);
    assert.deepEqual(find(proseOf(right)), []);
  });
  test(`${rule}: every document`, () => {
    assert.ok(documents.length > 100, 'the documents were found');
    assert.deepEqual(documents.flatMap(({ file, prose }) => find(prose).map((what) => `${file}: ${what}`)), []);
  });
}

test('the changelog says in one short sentence each what a user notices, and links the rest', () => {
  const text = readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  assert.ok(text.length <= 8000, `${text.length} characters. Details belong in the changelog of the package`);
  const entries = text.split('\n').filter((line) => line.startsWith('- '));
  assert.deepEqual(entries.filter((entry) => entry.length > 240).map((entry) => `${entry.length}: ${entry.slice(0, 60)}`), []);
  assert.match(text, /blob\/[0-9a-f]{40}\/CHANGELOG\.md/);
});

test('the page about accessibility is where GitHub and a reader look for it', () => {
  const page = readFileSync(path.join(root, 'ACCESSIBILITY.md'), 'utf8');
  for (const heading of ['What we aim for', 'Where it works', 'Known barriers', 'Report a barrier', 'For contributors', 'Who looks after this page'])
    assert.match(page, new RegExp(`^## ${heading}$`, 'm'));
  for (const file of ['README.md', 'CONTRIBUTING.md']) assert.match(readFileSync(path.join(root, file), 'utf8'), /\]\(ACCESSIBILITY\.md[#)]/, file);
  assert.match(readFileSync(path.join(root, '.github/ISSUE_TEMPLATE/accessibility_barrier.yml'), 'utf8'), /labels: \["accessibility"\]/);
});
