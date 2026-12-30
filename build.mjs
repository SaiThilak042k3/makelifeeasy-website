// Turns content/*.md into static pages in dist/.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { marked } from 'marked';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const read = (path) => readFile(here(path), 'utf8');

export const site = JSON.parse(await read('site.json'));
/** The text pages hold Markdown only. Raw HTML could send a visitor anywhere, for example with a meta tag. */
function plain(markdown, name) {
  marked.walkTokens(marked.lexer(markdown), ({ type, raw }) => {
    if (type === 'html' || type === 'image')
      throw new Error(`${name}: HTML and pictures aren't allowed: ${raw.trim().slice(0, 80)}`);
  });
  return markdown;
}

const template = await read('src/template.html');

/** Writes the whole site for these settings into the folder `dist`. */
export async function buildSite(site, dist, readContent = (name) => read(`content/${name}`)) {
  // Only these content files are published. claims.md never is.
  const pages = [
    { file: 'index', url: '/', content: 'home' },
    { file: 'support', url: '/support', content: 'support' },
    { file: 'interested', url: '/interested', content: 'interested' },
    { file: '404' },
  ];
  const headerLinks = [
    ['/support', 'Support'],
    [site.policyUrl, 'Privacy'],
    ['/interested', 'Get updates'],
  ];
  const footerLinks = [
    ['/', 'Home'],
    ['/support', 'Support'],
    [site.policyUrl, 'Privacy policy'],
    [site.deletionUrl, 'Delete your account'],
    ['/interested', 'Get updates'],
  ];

  const escape = (text) =>
    text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  function fill(source, name) {
    // {{#open after}}...{{/}} is kept only while signUps in site.json has one of the named states.
    const text = source.replace(/\{\{#([a-z ]+)\}\}([\s\S]*?)\{\{\/\}\}/g, (_, states, inner) =>
      states.split(' ').includes(site.signUps) ? inner.replace(/^\n+|\n+$/g, '') : '',
    );
    return text.replace(/\{\{\s*([^}]*?)\s*\}\}/g, (match, key) => {
      if (!site[key]) throw new Error(`${name}: no value in site.json for ${match}`);
      return site[key];
    });
  }

  /** Puts each "##" section in its own card. */
  function cards(html) {
    const [intro, ...sections] = html.split(/(?=<h2)/);
    return {
      intro,
      sections: sections.map((s) => `<section class="card">${s}</section>`).join('\n'),
    };
  }

  // A decorative chart shape with no figures.
  const ring = `<svg class="ring" viewBox="0 0 80 80" aria-hidden="true" focusable="false" fill="none" stroke-width="14">
<circle cx="40" cy="40" r="31" stroke="#fff" stroke-opacity=".25"/>
<path d="M40 9a31 31 0 0 1 29.5 40.6" stroke="#7ddc9f"/>
<path d="M69.5 49.6a31 31 0 0 1-40 20" stroke="#ff8f3f"/>
<path d="M29.5 69.6a31 31 0 0 1-19.2-19" stroke="#e8b923"/>
</svg>`;

  function home(markdown) {
    const { intro, sections } = cards(marked.parse(markdown));
    // A paragraph that is only a link is the main button.
    const hero = intro.replace(/<p>(<a )([^>]*>[^<]*<\/a>)<\/p>/, '<p>$1class="button" $2</p>');
    // The last paragraph of the page stays inside the last card.
    return `<div class="hero">${ring}${hero}</div>\n${sections}`;
  }

  function article(markdown) {
    const { intro, sections } = cards(marked.parse(markdown));
    const heading = intro.match(/<h1>.*<\/h1>/)[0];
    const rest = intro.replace(heading, '').trim();
    const body = rest ? `<div class="${sections ? 'intro' : 'card'}">${rest}</div>` : '';
    return `${heading}\n${body}\n${sections}`;
  }

  /** content/interested.md describes the form. Every word shown comes from it. */
  function interested(markdown) {
    const find = (pattern) => {
      const match = markdown.match(pattern);
      if (!match) throw new Error(`interested.md: nothing matches ${pattern}`);
      return match[1].trim();
    };
    const inline = (text) => marked.parseInline(text);
    const message = (key) => escape(find(new RegExp(`^- ${key}[^:\\n]*: "(.*)"$`, 'm')));
    const title = find(/^# (.*)$/m);
    const intro = find(/^# .*\n\n([\s\S]*?)\n\n## Form/m);
    const emailLabel = find(/^- \*\*(.*?)\*\* \(required\)$/m);
    const testLabel = find(/^- \*\*(.*?)\*\* \(optional tick box\)$/m);
    const consentLabel = find(/^- \*\*(.*?)\*\* \(required tick box/m);
    const button = find(/^- Button: \*\*(.*?)\*\*$/m);
    const beside = find(/^Beside the form: (.*)$/m);
    const open = site.signUps === 'open';

    return `<h1>${inline(title)}</h1>
<div class="intro">${marked.parse(intro)}</div>
${open ? '' : `<p class="notice">${message('Closed')}</p>`}
<div class="card">
<p id="purpose">${inline(beside)}</p>
<form novalidate aria-describedby="purpose" data-closed="${message('Closed')}" data-sending="${message('Sending')}" data-saved="${message('Saved')}" data-offline="${message('No internet')}" data-failed="${message('Anything else')}" data-refused="${message('Refused')}">
<div class="field">
<label for="email">${inline(emailLabel)} <span class="hint">(required)</span></label>
<input id="email" type="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254" required aria-describedby="email-error" data-error="${message('Email missing or wrong')}">
<p class="error" id="email-error" aria-live="polite"></p>
</div>
<div class="field">
<label class="check"><input id="test" type="checkbox"><span>${inline(testLabel)} <span class="hint">(optional)</span></span></label>
<label class="check"><input id="consent" type="checkbox" required aria-describedby="consent-error" data-error="${message('Box not ticked')}"><span>${inline(consentLabel)} <span class="hint">(required)</span></span></label>
<p class="error" id="consent-error" aria-live="polite"></p>
</div>
<button class="button" type="submit" disabled>${inline(button)}</button>
<p class="status" id="status" role="status"></p>
<noscript><p>${message(open ? 'No JavaScript' : 'Closed')}</p></noscript>
</form>
</div>`;
  }

  const notFound = `<h1>Page not found</h1>
<div class="card"><p>There is no page at this address.</p><p><a class="button" href="/">Go to the home page</a></p></div>`;

  const links = (list, url) =>
    list
      .map(([href, label]) => {
        const current = href === url ? ' aria-current="page"' : '';
        return `<a href="${href}"${current}>${label}</a>`;
      })
      .join('');

  await rm(dist, { recursive: true, force: true });
  await mkdir(`${dist}/fonts`, { recursive: true });

  for (const { file, url, content } of pages) {
    let body = notFound;
    let title = 'Page not found';
    if (content) {
      const name = `${content}.md`;
      // Checked after filling in, because that could put two halves of a tag together.
      const markdown = plain(fill(await readContent(name), name), name);
      title = markdown.match(/^# (.*)$/m)[1];
      const render = { home, interested }[content] ?? article;
      body = render(markdown);
    }
    const values = {
      title: escape(title.includes(site.appName) ? title : `${title} | ${site.appName}`),
      description: escape(`${title}. ${site.appName}.`),
      script: content === 'interested' ? '<script src="/form.js" defer></script>' : '',
      page: content === 'home' ? 'home' : 'page',
      appName: escape(site.appName),
      url: escape(`${site.url}${url ?? '/'}`),
      image: escape(`${site.url}/link-preview.png`),
      contactEmail: escape(site.contactEmail),
      nav: links(headerLinks, url),
      footer: links(footerLinks, url),
      content: body,
    };
    const html = template.replace(/\[\[(\w+)\]\]/g, (_, key) => values[key]);
    await writeFile(`${dist}/${file}.html`, html);
  }

  for (const name of ['style.css', 'favicon.svg', 'link-preview.png']) {
    await cp(here(`src/${name}`), `${dist}/${name}`);
  }
  await build({
    entryPoints: [here(site.signUps === 'open' ? 'src/form-open.js' : 'src/form-closed.js')],
    outfile: `${dist}/form.js`,
    bundle: true,
    minify: site.signUps === 'open',
    legalComments: 'eof',
    target: 'es2022',
    define: {
      FIREBASE: JSON.stringify(site.firebase),
      RECAPTCHA_KEY: JSON.stringify(site.recaptchaKey),
    },
    logLevel: 'warning',
  });

  // Fonts are served from our own site, so a visitor's browser never calls Google for them.
  const fonts = here('node_modules/@expo-google-fonts');
  for (const [family, ...weights] of [
    ['figtree', '400Regular', '600SemiBold', '700Bold'],
    ['fraunces', '500Medium'],
  ]) {
    for (const weight of weights) {
      const name = `${family[0].toUpperCase()}${family.slice(1)}_${weight}.ttf`;
      await cp(`${fonts}/${family}/${weight}/${name}`, `${dist}/fonts/${name}`);
    }
    await cp(`${fonts}/${family}/LICENSE_FONT`, `${dist}/fonts/LICENSE-${family}.txt`);
  }

  return pages.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const count = await buildSite(site, here('dist'));
  console.log(`Built ${count} pages in dist`);
}
