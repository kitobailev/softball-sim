// Plays 100 whole seasons and prints the average score. Takes about two minutes.
import { spawnSync } from 'node:child_process';

const { status } = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'tests/seasons'], { stdio: 'inherit', env: { ...process.env, SEASONS: process.argv[2] ?? '100' } });
process.exit(status ?? 1);
