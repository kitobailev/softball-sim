import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import text from './data/text.json' with { type: 'json' };
import squad from './data/basemakers.json' with { type: 'json' };
import { defineConfig, type Plugin } from 'vite';

/** Puts the name of the game, which is only written in data/text.json, on the tab and on the installed app. */
const named = (): Plugin => ({
  name: 'named',
  transformIndexHtml: (html) => ({ html: html.replace('%NAME%', text.title), tags: [{ tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' }] }),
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
    const extras = readdirSync('public', { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath}/${f.name}`.replaceAll('\\', '/'));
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

// A relative base lets the same build work locally and under /softball-sim/ on GitHub Pages.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 2000 }, plugins: [named(), offline()] });
