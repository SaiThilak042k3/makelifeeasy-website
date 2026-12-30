// Builds the site, then checks links, placeholders and outside resources in every sign-up state.
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildSite, site } from './build.mjs';

const read = (path) => readFile(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const problems = [];

// The content security policies firebase.json must hold, word for word. The second one is only for
// /interested, and only while sign-ups are open.
const strictPolicy =
  "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; script-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";
const openPolicy = `default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/; connect-src ${site.firebase.databaseURL} https://content-firebaseappcheck.googleapis.com https://www.google.com/recaptcha/; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`;

// Every word the closed form's script may hold. A list of banned words would miss some way out, so
// a new word fails here. Before adding it, make sure it can't send, store, log or redirect anything.
const closedWords = new Set(
  `$ 0 2 254 6 9 _ a addEventListener address aria async await button change check checked closed
   consent const dataset disabled document email error event false fields filter focus for form
   function getAttribute getElementById id if input invalid isAddress length message messages
   of ok preventDefault querySelector reset return save saved sending setAttribute setUpForm
   signUp status strict String submit test text textContent toLowerCase trim true use value
   var z z0`.split(/\s+/),
);

// The only addresses the open form's script may hold, apart from our database's. Those of Google that it calls are also in
// openPolicy. The others are links in Firebase's messages and licence.
const allowed = [
  'https://content-firebaseappcheck.googleapis.com/',
  'https://www.google.com/recaptcha/',
  'https://console.firebase.google.com/',
  'https://firebase.google.com/',
  'http://www.apache.org/licenses/LICENSE-2.0',
];

// The only places a page may lead to outside this site, and the only tags it may hold.
const linkHosts = ['makelifeeasystudios.web.app', 'policies.google.com'];
const tags = new Set(
  `!doctype a body button circle code em div footer form h1 h2 h3 head header html img input label
   li link main meta nav noscript ol p path script section span strong svg title ul`.split(/\s+/),
);

async function checkFiles(dist, state) {
  const files = new Set(await readdir(dist, { recursive: true }));
  const report = (text) => problems.push(`signUps "${state}": ${text}`);
  const target = (url) => {
    const path = url.split(/[?#]/)[0].slice(1) || 'index';
    return files.has(path) || files.has(`${path}.html`);
  };

  for (const name of files) {
    if (!/\.(html|css|js|svg)$/.test(name)) continue;
    const text = await readFile(join(dist, name), 'utf8');

    if (name.endsWith('.js')) {
      const addresses = text.match(/(?:https?|wss?):\/\/[^\s"'`]*/g) ?? [];
      if (state === 'open') {
        for (const url of addresses) {
          const ours = url === site.firebase.databaseURL;
          if (!ours && !allowed.some((start) => url.startsWith(start)))
            report(`${name}: holds ${url}`);
        }
      } else {
        // The bundler's "// src/form.js" lines aren't code.
        const words = text.replace(/^\s*\/\/ src\/.*$/gm, '').match(/[\p{L}\p{N}_$]+/gu) ?? [];
        const unknown = [...new Set(words)].filter((word) => !closedWords.has(word));
        if (unknown.length) report(`${name}: words not in closedWords: ${unknown.join(', ')}`);
      }
      continue;
    }

    if (/\{\{|\}\}|\[\[|\]\]/.test(text)) report(`${name}: placeholder left`);
    const resources = [
      ...text.matchAll(/<(?:script|img|iframe|source|video|audio|embed)\b[^>]*?\ssrc="([^"]*)"/g),
      ...text.matchAll(/<link\b[^>]*?\shref="([^"]*)"/g),
      ...text.matchAll(/url\(\s*['"]?([^'")]*)/g),
      ...text.matchAll(/@import\s+['"]([^'"]*)/g),
    ].map((m) => m[1]);
    for (const url of resources) {
      if (!url.startsWith('/') || url.startsWith('//')) report(`${name}: loads ${url}`);
      else if (!target(url)) report(`${name}: missing ${url}`);
    }
    if (name.endsWith('.html')) {
      for (const [, tag] of text.matchAll(/<\/?([^\s>/]+)/g))
        if (!tags.has(tag.toLowerCase())) report(`${name}: holds the tag ${tag}`);
      if (/http-equiv/i.test(text)) report(`${name}: holds http-equiv`);
      const image = /property="og:image" content="([^"]*)"/.exec(text)?.[1];
      if (!image?.startsWith(`${site.url}/`) || !target(image.slice(site.url.length)))
        report(`${name}: the link preview picture is missing`);
    }
    for (const [, url] of text.matchAll(/<a\b[^>]*?\shref="([^"]*)"/g)) {
      if (
        url.startsWith('#') ||
        /^mailto:([^?]*)(\?subject=[^&]*)?$/.exec(url)?.[1] === site.contactEmail
      )
        continue;
      if (/^https:\/\//.test(url)) {
        const { host, username } = new URL(url);
        if (!linkHosts.includes(host) || username) report(`${name}: links to ${host}`);
        continue;
      }
      if (!url.startsWith('/') || !target(url)) report(`${name}: broken link ${url}`);
    }
  }
}

const states = ['before', 'open', 'after'];
if (!states.includes(site.signUps)) problems.push(`site.json: signUps must be one of ${states}`);
for (const state of states) {
  if (state === site.signUps) continue;
  const folder = await mkdtemp(join(tmpdir(), 'website-'));
  await buildSite({ ...site, signUps: state }, folder);
  await checkFiles(folder, state);
  await rm(folder, { recursive: true });
}
// The real one, last, is what a deploy publishes.
const dist = fileURLToPath(new URL('dist', import.meta.url));
await buildSite(site, dist);
await checkFiles(dist, site.signUps);

if (site.signUps === 'open') {
  if (!site.firebase.databaseURL) problems.push('site.json: open sign-ups need databaseURL');
  if (!site.recaptchaKey) problems.push('site.json: open sign-ups need recaptchaKey');
  if (!site.firebase.apiKey) problems.push('site.json: open sign-ups need firebase.apiKey');
}

// Google Play and the app rely on these two pages. They belong to the app, not to this website.
for (const key of ['policyUrl', 'deletionUrl']) {
  if (!site[key].startsWith('https://makelifeeasystudios.web.app/'))
    problems.push(`site.json: ${key} must stay on the app's own address`);
}

const config = JSON.parse(await read('firebase.json'));
// A deploy hook would run on the computer of the person who publishes, with their sign-in.
const deployFields = {
  hosting: ['site', 'public', 'cleanUrls', 'trailingSlash', 'ignore', 'headers', 'redirects'],
  database: ['rules'],
  emulators: ['database', 'ui'],
};
for (const [part, value] of Object.entries(config)) {
  const fields = Array.isArray(value) ? ['a list'] : Object.keys(value);
  const unknown = fields.filter((field) => !deployFields[part]?.includes(field));
  if (!deployFields[part] || unknown.length)
    problems.push(`firebase.json: "${part}" may not hold ${unknown.join(', ') || 'anything'}`);
}

const policies = config.hosting.headers.flatMap(({ source, headers }) =>
  headers
    .filter(({ key }) => key.toLowerCase() === 'content-security-policy')
    .map(({ value }) => [source, value]),
);
const expected = [['**', strictPolicy]];
if (site.signUps === 'open') expected.push(['/interested', openPolicy]);
if (JSON.stringify(policies) !== JSON.stringify(expected)) {
  problems.push(
    'firebase.json: needs strictPolicy from check.mjs for "**", then openPolicy for "/interested" only while sign-ups are open',
  );
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('Website check passed');
