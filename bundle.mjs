// Checks the site, then packs it into website-publish.zip for Cloud Shell (README.md, "Deploy").
import { execFileSync } from 'node:child_process';
import { mkdtemp, cp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
execFileSync('node', [here('check.mjs')], { stdio: 'inherit' });

const folder = await mkdtemp(join(tmpdir(), 'website-'));
const config = JSON.parse(await readFile(here('firebase.json'), 'utf8'));
// The check has just run, and the zip doesn't hold what it needs.
delete config.hosting.predeploy;
delete config.emulators;
await cp(here('dist'), join(folder, 'dist'), { recursive: true });
await cp(here(config.database.rules), join(folder, config.database.rules));
await writeFile(join(folder, 'firebase.json'), JSON.stringify(config, null, 2));

const zip = here('website-publish.zip');
await rm(zip, { force: true });
execFileSync('zip', ['-qr', zip, '.'], { cwd: folder });
await rm(folder, { recursive: true });
console.log(`Packed ${zip}`);
