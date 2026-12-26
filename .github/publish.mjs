// Puts dist/ online at the website's own address (docs/WEBSITE.md, "Publishing"). It runs only in
// publish.yml, for a change the owner has merged into main. It uses no package, because it is the
// only code here that runs with a Google login, and that login can do nothing but publish this site.
import { createHash } from 'node:crypto';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const SITE = 'makelifeeasy-studios';
const PROVIDER =
  'projects/859689515340/locations/global/workloadIdentityPools/github/providers/website';
const ACCOUNT = 'website-publisher@makelifeeasy-studios.iam.gserviceaccount.com';
// SHA-256 of the key and the Firebase settings the owner has approved in site.json, so that a
// sign-up can only go to our database.
const APPROVED = '39322e8cb197158ee6ea5a99ccd134b6b6d9398d1a7743744e6ee79fc73eb8e7';

// SHA-256 of the database rules that are live. This login can't publish rules, and new pages may
// need new ones, so a change stops here until the owner's side has published them by hand.
const LIVE_RULES = 'f6447e559d6b38bc0e6a04a959a77e386f4b6c17cf8ab82db5f3fb2c74ee061f';

const HOSTING = 'https://firebasehosting.googleapis.com/v1beta1';
const json = async (name) => JSON.parse(await readFile(name, 'utf8'));

async function call(url, { headers, ...options } = {}) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000), headers, ...options });
  // Only the status and Google's message: a request could hold the login.
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${new URL(url).host} answered ${response.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : {};
}
const post = (url, body, headers) =>
  call(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

/** Trades GitHub's proof of "this workflow, on main" for a Google login of 10 minutes. No key exists. */
async function login() {
  const audience = `//iam.googleapis.com/${PROVIDER}`;
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: token } = process.env;
  const github = await call(`${url}&audience=${encodeURIComponent(`https:${audience}`)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const google = await post('https://sts.googleapis.com/v1/token', {
    grantType: 'urn:ietf:params:oauth:grant-type:token-exchange',
    audience,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    requestedTokenType: 'urn:ietf:params:oauth:token-type:access_token',
    subjectTokenType: 'urn:ietf:params:oauth:token-type:jwt',
    subjectToken: github.value,
  });
  const { accessToken } = await post(
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${ACCOUNT}:generateAccessToken`,
    { scope: ['https://www.googleapis.com/auth/firebase.hosting'], lifetime: '600s' },
    { Authorization: `Bearer ${google.access_token}` },
  );
  return { Authorization: `Bearer ${accessToken}` };
}

/** The settings of firebase.json in the words of Google's Hosting service. */
export function servingConfig({ cleanUrls, trailingSlash, headers, redirects }) {
  return {
    cleanUrls,
    trailingSlashBehavior: trailingSlash ? 'ADD' : 'REMOVE',
    headers: headers.map(({ source, headers }) => ({
      glob: source,
      headers: Object.fromEntries(headers.map(({ key, value }) => [key, value])),
    })),
    redirects: redirects.map(({ source, destination, type }) => ({
      glob: source,
      statusCode: type,
      location: destination,
    })),
  };
}

const fingerprint = (content) => createHash('sha256').update(content).digest('hex');

/** An old run can be started again, and would put an old site back. */
async function checkNewest() {
  const { GITHUB_REPOSITORY, GITHUB_SHA, GH_TOKEN } = process.env;
  const newest = await call(
    `https://api.github.com/repos/${GITHUB_REPOSITORY}/git/ref/heads/main`,
    {
      headers: { Authorization: `Bearer ${GH_TOKEN}` },
    },
  );
  if (newest.object.sha !== GITHUB_SHA)
    throw new Error("This isn't the newest commit of main. Only the newest one is published");
}

export async function publish() {
  const site = await json('site.json');
  const { hosting } = await json('firebase.json');
  if (fingerprint(JSON.stringify([site.recaptchaKey, site.firebase])) !== APPROVED)
    throw new Error("site.json: the settings aren't the approved ones");
  if (fingerprint(await readFile('database.rules.json')) !== LIVE_RULES)
    throw new Error("The database rules changed. The owner's side publishes this release by hand");
  if (hosting.site !== SITE) throw new Error("firebase.json: site isn't the approved one");

  const files = {};
  const contents = new Map();
  for (const name of await readdir('dist', { recursive: true })) {
    const info = await lstat(`dist/${name}`);
    if (info.isDirectory()) continue;
    if (!info.isFile()) throw new Error(`dist/${name} isn't a normal file`);
    const packed = gzipSync(await readFile(`dist/${name}`), { level: 9 });
    const hash = fingerprint(packed);
    files[`/${name}`] = hash;
    contents.set(hash, packed);
  }
  if (!files['/index.html']) throw new Error('dist holds no home page');

  await checkNewest();
  const auth = await login();
  const version = await post(
    `${HOSTING}/sites/${SITE}/versions`,
    { config: servingConfig(hosting) },
    auth,
  );
  const { uploadRequiredHashes = [], uploadUrl } = await post(
    `${HOSTING}/${version.name}:populateFiles`,
    { files },
    auth,
  );
  for (const hash of uploadRequiredHashes) {
    await call(`${uploadUrl}/${hash}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', ...auth },
      body: contents.get(hash),
    });
  }
  await call(`${HOSTING}/${version.name}?updateMask=status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...auth },
    body: JSON.stringify({ status: 'FINALIZED' }),
  });
  // Until this line, visitors still get the old site. It changes at once and as a whole.
  await post(
    `${HOSTING}/sites/${SITE}/releases?versionName=${version.name}`,
    { message: `main ${process.env.GITHUB_SHA}` },
    auth,
  );
  console.log(`Published ${Object.keys(files).length} files as ${version.name}`);
}

/** Google needs up to a minute to show a release everywhere. */
export async function checkLive(pause = 10000) {
  const pages = (await readdir('dist')).filter((name) => /\.(html|css|js)$/.test(name));
  for (const name of pages) {
    const path = name === 'index.html' ? '' : name.replace(/\.html$/, '');
    const wanted = await readFile(`dist/${name}`, 'utf8');
    for (let tries = 1; ; tries++) {
      const response = await fetch(`https://${SITE}.web.app/${path}`);
      if ((await response.text()) === wanted) break;
      if (tries === 12) throw new Error(`The live /${path} isn't the page we published`);
      await new Promise((done) => setTimeout(done, pause));
    }
  }
  console.log(`The live site matches: ${pages.length} files`);
}

if (process.argv[2] === 'run') {
  await publish();
  await checkLive();
}
