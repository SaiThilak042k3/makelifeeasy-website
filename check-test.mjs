// Tries to get past check.mjs and the "Careful" check, the ways a pull request could (npm test).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFile, cp, mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
let copy;
before(async () => {
  copy = await mkdtemp(join(tmpdir(), 'check-'));
  const skip = /^(node_modules|dist|\.git)$/;
  await cp(here, copy, {
    recursive: true,
    filter: (path) => !skip.test(path.slice(here.length)),
  });
  await symlink(join(here, 'node_modules'), join(copy, 'node_modules'));
});
after(() => rm(copy, { recursive: true }));

const check = () => spawnSync('node', ['check.mjs'], { cwd: copy, encoding: 'utf8' });

test('the real pages pass', () => {
  const { status, stderr } = check();
  assert.equal(status, 0, stderr);
});

for (const [name, text, problem] of [
  ['a redirect', '<meta http-equiv="refresh" content="0;url=https://evil.example/">', /HTML/],
  ['HTML inside a sentence', 'Hello <b onclick="x()">you</b>', /HTML/],
  ['a tag in two halves', '<{{#open}}meta http-equiv="refresh" content="0">{{/}}', /HTML/],
  ['a comment', '<!-- hidden -->', /HTML/],
  ['a picture', '![a](https://evil.example/a.png)', /pictures/],
  ['a link to a strange site', '[Sign in](https://evil.example/)', /links to evil\.example/],
  ['a link that hides the site', '[a](https://policies.google.com@evil.example/)', /links to evil/],
  ['a link without https', '[a](http://policies.google.com/)', /broken link/],
  ['a link in capitals', '[a](HTTPS://evil.example/)', /broken link/],
  ['a link without a protocol', '[a](//evil.example/)', /broken link/],
  ['a bare address', 'Go to https://evil.example/ now', /links to evil\.example/],
  ['a link kept elsewhere', '[a][b]\n\n[b]: https://evil.example/', /links to evil\.example/],
  ['a script', '[a](javascript:alert)', /broken link/],
  ['mail to someone else', '[a](mailto:evil@evil.example)', /broken link/],
  ['a copy to someone else', '[a](mailto:{{contactEmail}}?cc=evil@evil.example)', /broken link/],
]) {
  test(`refused in a text page: ${name}`, async () => {
    const page = join(copy, 'content/home.md');
    const real = await readFile(page, 'utf8');
    await appendFile(page, `\n\n${text}\n`);
    const { status, stderr } = check();
    await cp(join(here, 'content/home.md'), page);
    assert.equal(await readFile(page, 'utf8'), real);
    assert.notEqual(status, 0);
    assert.match(stderr, problem);
  });
}

// The real lines of the workflow, run with these file names.
const workflow = await readFile(join(here, '.github/workflows/careful.yml'), 'utf8');
const safe = workflow.match(/^ *safe='(.*)'$/m)[1];
const search = workflow.match(/found=\$\((grep .*) <<< "\$files"/)[1];
const careful = (files) =>
  execFileSync('bash', ['-c', `${search} <<< "$files" || true`], {
    env: { ...process.env, safe, files },
    encoding: 'utf8',
  }).trim();

test('Careful is green for plain text, colours and the icon', () => {
  const files = 'content/home.md\ncontent/support.md\nsrc/style.css\nsrc/favicon.svg\nREADME.md';
  assert.equal(careful(`${files}\ndocs/WEBSITE.md`), '');
});

test('Careful is red for everything else', () => {
  for (const file of [
    'docs/.prettierrc.mjs',
    'src/.prettierrc.cjs',
    '.prettierrc',
    '.github/workflows/publish.yml',
    '.github/README.md',
    'content/interested.md',
    'content/new.md',
    'src/template.html',
    'src/form.js',
    'site.json',
    'package-lock.json',
    'CLAUDE.md',
    'AGENTS.md',
    'docs/CLAUDE.md',
    'docs/a/b.md',
    'docs/x.md/evil.mjs',
    'node_modules/marked/a.md',
  ])
    assert.equal(careful(`content/home.md\n${file}\nREADME.md`), file);
});
