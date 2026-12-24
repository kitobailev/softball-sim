// Plays seasons as several teams at once and prints how each got on. Name teams after the number of seasons for others:
// node tools/balance.mjs 12 the-crabs st-sluggers
import { spawn } from 'node:child_process';

const [many = '12', ...named] = process.argv.slice(2);
const teams = named.length ? named : ['basemakers', 'the-comix', 'water-raiders', 'team-sally-army'];
await Promise.all(teams.map((team) => new Promise((done) => {
  const run = spawn(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'tests/balance'], { env: { ...process.env, BALANCE: `${team},${many}` } });
  let said = '';
  for (const out of [run.stdout, run.stderr]) out.on('data', (d) => (said += d));
  run.on('close', () => {
    console.log(said.match(/RESULT (.*)/)?.[1] ?? `${team} failed\n${said.slice(-600)}`);
    done();
  });
})));
