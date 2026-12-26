import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import text from './data/text.json' with { type: 'json' };
import squad from './data/basemakers.json' with { type: 'json' };
import { defineConfig, type Plugin } from 'vite';

/** What a chat app shows when somebody sends the link. It reads the page without running it, so all of this has to be in the page, in full. */
const { address, about } = text.site;
const picture = squad.preview;
const PREVIEW = 'preview.jpg';
const preview = [
  ['name', 'description', about],
  ['property', 'og:type', 'website'],
  ['property', 'og:site_name', text.title],
  ['property', 'og:locale', 'en_GB'],
  ['property', 'og:title', `${text.title}: ${squad.edition}`],
  ['property', 'og:description', about],
  ['property', 'og:url', address],
  ['property', 'og:image', address + PREVIEW],
  ['property', 'og:image:type', 'image/jpeg'],
  ['property', 'og:image:width', '1200'],
  ['property', 'og:image:height', '630'],
  ['property', 'og:image:alt', picture],
  ['name', 'twitter:card', 'summary_large_image'],
  ['name', 'twitter:title', `${text.title}: ${squad.edition}`],
  ['name', 'twitter:description', about],
  ['name', 'twitter:image', address + PREVIEW],
  ['name', 'twitter:image:alt', picture],
].map(([kind, name, content]) => ({ tag: 'meta', attrs: { [kind]: name, content }, injectTo: 'head-prepend' as const }));

/** Puts the name of the game, which is only written in data/text.json, on the tab and on the installed app. */
const named = (): Plugin => ({
  name: 'named',
  transformIndexHtml: (html) => ({ html: html.replace('%NAME%', text.title), tags: [...preview, { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' }] }),
  generateBundle() {
    const manifest = JSON.parse(readFileSync('tools/manifest.json', 'utf8'));
    this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify({ name: `${text.title}: ${squad.edition}`, short_name: text.title, ...manifest }) });
  },
});

/** Writes the service worker, with a list of every file in the build. */
const offline = (): Plugin => ({
  name: 'offline',
  apply: 'build',
  enforce: 'post',
  generateBundle(_, bundle) {
    // The preview is for chat apps, so phones are not made to keep a copy.
    const extras = readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/')).filter((f) => !f.endsWith(PREVIEW));
    const hash = createHash('sha256');
    for (const name of Object.keys(bundle).sort()) {
      const file = bundle[name];
      hash.update(name).update(file.type === 'chunk' ? file.code : file.source);
    }
    for (const f of extras) hash.update(readFileSync(f));
    // Phones only need the newest font format, and only the letters the game uses.
    const files = ['./', ...Object.keys(bundle).filter((f) => f !== 'index.html' && !/\.woff$|cyrillic|greek/.test(f)), ...extras.map((f) => f.slice('public/'.length))];
    const source = readFileSync('tools/offline.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files));
    this.emitFile({ type: 'asset', fileName: 'offline.js', source });
  },
});

/** The commit this is built from, and when that was made in London. The same commit always builds the same game. */
const built = () => {
  try {
    const [id, at] = execFileSync('git', ['log', '-1', '--format=%h %cI', '--abbrev=7'], { encoding: 'utf8' }).trim().split(' ');
    return `${new Date(at).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' })}, ${new Date(at).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })} (${id})`;
  } catch {
    return 'unknown';
  }
};

// A relative base lets the same build work locally and under /softball-sim/ on GitHub Pages.
export default defineConfig({ base: './', define: { __BUILD__: JSON.stringify(built()) }, build: { chunkSizeWarningLimit: 2000 }, plugins: [named(), offline()] });
