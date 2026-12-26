// How often do match reports repeat themselves? Writes a few hundred in a row in every style, and counts.
//   node tools/reports.mjs                 how often a sentence comes back within the last 10 and the last 50 reports
//   node tools/reports.mjs read email 5    prints five from the middle of the run, to be read
import { createServer } from 'vite';

const COUNT = 300;
const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const load = (file) => server.ssrLoadModule(`/src/sim/${file}.ts`);
const [S, R, P, T] = await Promise.all(['season', 'report', 'prep', 'rng'].map(load));
const rng = T.createRng(2028);
const played = [];
for (let seed = 1; played.length < COUNT; seed++) {
  const s = S.newSeason(seed, seed);
  const before = [];
  while (!S.isOver(s)) {
    const fixture = S.ourFixture(s);
    if (fixture) {
      const match = S.simulateFixture(s, fixture, { difficulty: ['friendly', 'league', 'finals'][seed % 3] }).state;
      // Simulated matches are always played on crisps, and people like a change
      const kind = P.KINDS_OF_SNACK[Math.floor(rng.next() * P.KINDS_OF_SNACK.length)];
      match.snack = P.varietyFor(kind, Math.floor(rng.next() * 1e6))?.id ?? match.snack;
      played.push({ fixture, match, form: R.formOf(before) });
      before.push({ match, fixture });
    }
    for (const f of S.toPlay(s)) S.record(s, f, f.teams[0] < f.teams[1] ? [9, 4] : [4, 9]);
    S.nextWeek(s);
  }
}
played.length = COUNT;

let comic = false;
const texts = (b) => ({ list: () => b.items, rows: () => b.rows.map(([, v]) => v), picture: () => (comic ? [b.caption] : []), score: () => [], adventure: () => [b.intro, ...b.people.flatMap((p) => [p.scene, ...p.choices.map((c) => c.text)]), b.end] })[b.kind]?.() ?? [b.text];
const write = (id) => {
  const recent = {};
  comic = id === 'comic';
  return played.map(({ match, fixture, form }) => R.writeReport(match, id, { fixture, form, recent }));
};
const [, , read, which, n = '3'] = process.argv;
if (read === 'read') {
  const all = write(which === 'email' ? 'epic-email' : which);
  for (const r of all.slice(120, 120 + Number(n))) {
    console.log(`\n=== ${r.title}`);
    for (const b of r.blocks) if (!['score', 'picture'].includes(b.kind)) console.log(b.kind === 'heading' ? `-- ${b.text}` : b.kind === 'rows' ? b.rows.map((x) => `  ${x.join(': ')}`).join('\n') : texts(b).map((x) => (b.kind === 'list' ? `  * ${x}` : x)).join('\n'));
  }
} else {
  /** Names, scores and numbers taken out, so that the same sentence about somebody else still counts as the same. */
  const names = [...new Set(played.flatMap(({ match }) => match.teams.flatMap((t) => [t.name, ...Object.values(t.players).map((p) => p.name)])))].sort((a, b) => b.length - a.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const someone = new RegExp(`(?<![\\w])(?:${names.join('|')})(?![\\w])`, 'g');
  const plain = (x) => x.replace(someone, 'X').replace(/X(?:, X)*(?: and X)?/g, 'X').replace(/\d+(?:-\d+)?|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|first|second|third|fourth|fifth|sixth|seventh)\b/gi, '#').toLowerCase();
  const share = (all, back) => {
    let same = 0, total = 0;
    all.forEach((said, i) => {
      if (i < 50) return;
      const lately = new Set(all.slice(i - back, i).flat());
      for (const x of said) (total++, lately.has(x) && same++);
    });
    return `${((100 * same) / Math.max(1, total)).toFixed(1)}%`.padStart(6);
  };
  console.log(`${''.padEnd(12)}word for word   whoever it is about   opening line    closing line     words`);
  console.log(`${''.padEnd(12)}  10     50        10     50          10     50       10     50`);
  // Each style on its own, and then taking turns, which is how the game does it
  const inTurn = () => {
    const recent = {};
    comic = false;
    return played.map(({ match, fixture, form }, i) => R.writeReport(match, R.FORMATS[i % R.FORMATS.length].id, { fixture, form, recent }));
  };
  for (const id of [...R.FORMATS.map((f) => f.id), 'in turn']) {
    const reports = id === 'in turn' ? inTurn() : write(id);
    const said = reports.map((r) => r.blocks.flatMap(texts).flatMap(R.sentencesOf).filter((x) => x.split(' ').length > 3));
    if (process.env.MOST === id) {
      const count = new Map();
      for (const x of said.flat()) count.set(plain(x), (count.get(plain(x)) ?? 0) + 1);
      console.log([...count].sort((a, b) => b[1] - a[1]).slice(0, 45).map(([x, k]) => `${k} ${x}`).join('\n'));
    }
    const alike = said.map((x) => x.map(plain));
    const of = (all) => `${share(all, 10)} ${share(all, 50)}`;
    const words = reports.map((r) => r.blocks.flatMap(texts).join(' ').split(/\s+/).length).sort((a, b) => a - b);
    console.log(`${id.padEnd(10)}${of(said)}    ${of(alike)}     ${of(alike.map((x) => x.slice(0, 1)))}   ${of(alike.map((x) => x.slice(-1)))}     ${words[15]} to ${words.at(-15)}`);
  }
}
await server.close();
