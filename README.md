# London Charity Softball Sim: Basemakers Edition

A mobile-first retro softball game, made for one real team.

**Play it:** https://kitobailev.github.io/softball-sim/

Stage 2 of the [build plan](docs/build-plan.md) is playable: a full four-innings match at any of three London parks, plus batting practice.

## Working on it

Needs [Node](https://nodejs.org).

```
npm install
npm run dev        # play it locally
npm test           # rules and balance tests
npm run test:browser   # plays the built game at phone size
npm run validate   # check the data files
```

Every push to `main` is tested, then published to the link above.
