# London Charity Softball Sim: Basemakers Edition

A mobile-first retro softball game, made for one real team to play. The code is public, so use first names only, plus an initial where two people share a name. Never add surnames.

## Read first

1. `docs/game-design.md`: what the game is and how it should feel
2. `docs/build-plan.md`: the stages. Work on one stage at a time
3. `data/*.json`: rules, teams, players, venues and events

## Technical choices

- TypeScript (strict), Phaser 3 and Vite, delivered as an installable web app that works offline.
- Landscape, two thumbs: left aims, right presses. 60fps on a mid-range phone.
- Nothing but players, bases and the ball goes on the pitch. No goalposts. Arty sits off to the side with the bags.
- The stage is at least 320x180 game pixels and grows to fill the phone. Art is drawn at about twice that detail and scales by whole device pixels, with nearest-neighbour rendering. Lay things out from the middle or an edge, never from a fixed width.
- All art is drawn in code, in `src/ui/art/`: `paint.ts` has the tools, `people.ts` the figures and poses, `parks.ts` the parks, `places.ts` the office and pub. Colours and what is in each park come from `data/venues.json`. Parks are painted in a web worker so the game never stutters.
- Players are drawn from `look` in `data/basemakers.json`, using the options in `data/looks.json`. Anyone who has not described themselves gets the neutral default.
- Saves stay on the device. No accounts, server, analytics or adverts.
- Put match logic in `src/sim/` with no Phaser imports, so matches can run without graphics.
- Use a seeded random number generator in `src/sim/`, so any match can be replayed in a test.

## Built to last

This is a long-term project and quality matters more than speed. Every stage should leave the game easier to change.

- Keep three layers apart: rules and maths in `src/sim/`, drawing and screens in `src/ui/`, content and balance in `data/`.
- Fix the cause, not the symptom. Tidy code that a new feature has outgrown before adding to it.
- One engine plays every match. `src/sim/play.ts` runs a ball in play the same way whether a person is tapping or nobody is watching.
- Every rule, and every bug fixed, gets a test. `npm test` covers the rules, `npm run test:browser` plays the built game at phone size. Check balance by simulating many at bats or matches, with margins bigger than chance.
- Give saved data a version number, and carry old saves forward when the format changes.
- Add a dependency only when it clearly earns its place.
- Judge how it feels on a real phone. Record play-test feedback in `docs/playtest-log.md`.

## Rules for working

- Load content from `data/`. Never hard-code names, rules, colours or balance numbers.
- When the save format changes, raise `VERSION` in `src/state/save.ts` and add a migration.
- Run `node tools/validate-data.mjs` after changing anything in `data/`.
- `docs/` and `data/` hold known gaps, marked `Confirmed: false`, `draft`, `placeholder` or `null`. Do not invent facts about real people to fill them. Ask, or use a neutral default.
- Stop at the end of each stage, say how to try it on a phone, and wait for feedback.
- Use UK English in all game text. No em dashes.

## People and brands

- Every named Basemaker is a real person. Jokes should be ones they would enjoy.
- Show a player or legend only when `agreedToAppear` is `true`. The current squad and legends are set to `true`.
- Show skills on a three-block scale, with the title from `data/skills.json` where there is room. Never show the underlying number, and never word a low skill as an insult.
- Leave out health, relationships and anything private, even if it appears in a match report.
- No BHF, league, sponsor or charity logos. Opposition players are fictional.
- Music and sound must be original or licensed for use. No recordings of commercial songs.
