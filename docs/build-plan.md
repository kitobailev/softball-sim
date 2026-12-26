# Build plan

Finish and play-test each stage before starting the next. On 22 December 2026 stages 3, 5 and parts of 6 were built ahead of play-testing, on a request passed on from Keith by another Claude session.

## Stage 1: one at bat

Pitch arrives, player aims and swings or leaves it, result is shown.

**Done when:**

- Strikes, balls, fouls, outs and walks follow `data/rules.json`.
- Power, Contact, Discipline and Pitching each make a visible difference.
- Automated tests cover the count, the strike zone, and fair or foul.
- Someone who has not read the rules can hit the ball within a minute.

## Stage 2: a full match

Four innings at Hyde Park against one opponent, with fielding, running and scoring.

**Done when:**

- The default line-up can play a complete match, including forced runners and three outs.
- The batting order carries over between innings.
- A match can be paused, closed and resumed.
- A match takes five to eight minutes.

## Stage 3: a season

All 48 teams, simulated results, tables, knockouts and the calendar.

**Done when:**

- Simulated teams average roughly 14.5 runs a match over 100 seasons.
- Every team reaches the right knockout competition.
- The Basemakers do not win the Cup every time on League difficulty.

**Progress:** built, waiting for a play-test. Over 100 simulated seasons (17,300 matches) teams averaged 14.55 runs, and the Basemakers won 17 Cups. A scripted player with good timing won one Cup in three. `npm run seasons` repeats the 100 seasons.

**Decided:** Keith confirmed the order for teams level on points on 23 December 2026.

## Art, built before stage 3

Three parks, the office, the pub, animated players, a camera that follows high balls, dust, long shadows and beamer celebrations.

**Still to do:**

- Players' own looks, as each person describes themselves.
- The front of Greater London House: Keith asked on 23 December 2026 for more detail, with the steps that run up between the cats to the entrance. Drawn the same day from public photos on Wikimedia Commons. Keith has checked it from a screenshot and says it looks right.
- Keith to check the pub and Finsbury Park against the real places.
- Hyde Park's patchy and Tundra ground is drawn, but only appears once the season calendar decides when.

## Stage 4: team life

On 23 December 2026 Keith asked to move on to stages that do not need his input, after a lot of work on the visuals. That message was passed on by another Claude session. Stage 4 therefore starts without the usual pause for a play-test. **Stages 3, 5 and 6 are still not play-tested.**

Each part is published by itself, once every check passes. Tick it off when it is live.

- [x] **A. Vibes and traits.** The Vibes meter with the mascot's face, or a plain one (`data/vibes.json`), and the slow-motion catch when it is full. Every trait in `data/basemakers.json` works in the match engine, for simulated and hand-played matches alike, and the game says when one does something.
- [x] **B. Events.** The events in `data/events.json`, each a short choice or moment with a real effect. They are logged, so match reports can mention them.
- [x] **C. Before the match.** Availability, training drills of about 20 seconds, snacks, tunes, optional costume, and tactical fields (`alignments` in `data/match.json`). Every choice changes something in the match. They are all on one screen with an answer already chosen, and are in `data/prep.json`.
- [x] **D. After the match.** Team photo with the mascot and the MVP lift, kept in the album with each report, then the pub: a tip from a veteran, the quiz and the chicken game. Each is worth something in the next match, and one tap skips them all. In `data/pub.json` and `data/quiz.json`.
- [x] **E. Legends.** Unlocks, the "old face" arrival, guest spots, tips at the pub, and Rachel's secret code and rewind, following `legendRules`. Who has come back is kept for good, and is listed in the album under "Old faces".

**Teams and editions.** On 23 December 2026 Keith said this is meant to be a London Charity Softball game with a Basemakers edition, and that in the end people should be able to play as any team. So, before part A is published:

- [x] The title is "LCSL 27/28" (Keith's choice, 23 December 2026; it was "London Charity Softball Sim"), with "Basemakers Edition" under it.
- [x] "Our team" is a value saved with the season and the line-up, not a constant. Everything that belongs only to the Basemakers comes from their edition.

Rules for all of it:

- Every feature works for a team with no edition: a generated squad with general traits, a plain meter face, a general clubhouse and pub, and reports with no Basemakers phrases. Arty, the black cats, the Sheephaven Bay, the legends and real names come from the edition, never from shared code or shared text.

- A match stays at five to eight minutes. Everything in C and D can be skipped with one tap, and has a sensible default.
- Run the 100 simulated seasons again after A, B, C and E. Teams average about 14.5 runs, and the Basemakers do not win the Cup most years.
- When the save format changes, raise the version, add a migration, and test that an older season still loads.
- Where something needs the team, use a neutral default and add it to "Questions for Keith" in `docs/playtest-log.md`. Never give a snack, drink, tune or look to a named person. Quiz questions are general knowledge or the rules of softball, never about team members.

**Done when:** every choice around a match changes something in it.

## Stage 5: match reports

Event log, then report formats in the order they unlock, with image export.

**Needs from the team:** copies of the match reports in `reports/`. The authors have agreed.

**Done when:** ten generated reports in a row are accurate and read differently.

**Progress:** built before stage 4, waiting for a play-test. All eight formats, a season album, and sharing as a picture. A line can only be used if everything it mentions is in the match log. Tests recount the log for 163 matches, check every number, and check ten reports in a row in each written format.

**Rewritten on 23 December 2026** after Keith asked for less AI language and some pictures. Reports now tell the match in order from the story worked out in `src/sim/story.ts`, with pictures and a line score. Tests check the order, the tone, repeated openings, scores that could not follow from one another, and that every innings that mattered is told.

**Left for later:** weather, snacks, costumes and other events, which the reports can only mention once stage 4 logs them. The "full team talk" setting also needs Keith.

## Stage 6: career, remaining parks and polish

After stage 4, in this order: medals, the cup lift and the banner photo, then the Old Faces match, then career mode.

Career mode, crowd pressure and the rest of Finsbury Park finals night, the Old Faces match, the Mind Mavericks final boss, sound and accessibility.

**Built after stage 4, waiting for a play-test:**

- Medals at the end of a season, counted from the match logs. The awards are in `data/medals.json`.
- Win a final and the MVP lifts the cup, then the team photo has medals and a banner. Lose it and they still get silver and a banner.
- Career mode: a new starter with a name, a look and the usual 35 points. They start on the bench, bat only for themselves, and earn a place. Skills grow from training, matches and tips at the pub, using `growth` in `data/skills.json`. The ladder is in `data/career.json`. It has a season and saves of its own.
- The Old Faces match, in the preseason week next to the friendly, once three legends are back.

**Built ahead of stage 4, waiting for a play-test:**

- Sounds and two original tunes, made in code from `data/sound.json`. Off switches in Settings.
- Less movement, as a setting as well as following the phone.
- Finsbury Park has a crowd. Late in a close match, whoever bats has a little less time.
- The Mind Mavericks turn up at the end of a season for anyone who has won the Cup. A scripted player beat them 9 times in 30 on League.
- The game installs like an app and opens with no signal. `tools/offline.js` keeps the copy.

**Not started, and why:**

- Crowd pressure beyond the late innings of a final, and more accessibility work: waiting for the play-test.

## Stage 7: play as any team

Keith said yes on 23 December 2026: "Go ahead with play as any team". Then: "I want the game to remain basemaker centric so pls don't make the other team selection too prominent for now".

So the game opens as the Basemakers Edition for everyone, and says nothing about other teams on the way in. The only way to another team is a quiet line low down in Settings. There is no team picker at the start and no button for sharing. A link such as `?team=the-crabs` works, for Keith to use, and always asks first. Where polish has to be shared out, the Basemakers Edition comes first.

- **A. Changing team.** Done. A picker with the Basemakers first, by letter or by league. Every team keeps its own season, career, line-up, looks, album and medals (`src/state/save.ts`), and the Basemakers' saves have not moved. Made-up kit colours for all 48 (`data/kits.json`), with a change of shirt whenever two sides are too alike.
- **B. A team that feels like theirs.** Done. Every team has a made-up squad, always the same one. Under Settings, "Your players" sets names, looks and kit colours, all kept on the phone. The home screen is a park on a summer evening with their players and bunting in their colours. The Basemakers' own names and kit cannot be changed, because they are real.
- **C. Playing against the Basemakers.** Done. Everyone else meets ten of the real Basemakers: the usual ten first, then whoever has played least, so three meetings running bring all 26, each where they really play. They come with their first names, looks and kit, and skills in the same proportion to one another. Their traits, the legends and the code stay in the Basemakers Edition. A report names a real Basemaker for something they did well, and says "their batter" when they are out.
- **D. Balance.** Done. A team starts in the league its 2026 record puts it in, with players a little better or worse to match. The team picker says how strong a side is in a word. `npm run balance` plays seasons as several teams and prints how each got on.

**Needs from the team:** nothing more. Keith has said yes both to teammates' first names being seen outside the team, and to the league's name and the real team names being used.

**Done when:** someone from another team can play a season as their own.

## The rule book, and rewards for knowing it

Keith, passed on by another Claude session on 24 December 2026: "Our captain is really hot on the rules. Would appreciate somewhere where they can be read in their entirety and something fun (esp in career mode but other places too) that rewards knowing the rules would be nice".

- **The rule book.** Done. Every rule on the league's five rules pages, in our own words, under the league's own numbers, in `data/rulebook.json`. "In the game" notes say where the game differs. It opens from the pause menu, Settings, and a small link when a rule decides a play. When the league changes a page, change the rule, then the `read` date.
- `facts` on a rule are the only things a question may rely on. `from` ties a fact to `data/rules.json`, and both the validator and a test check that they agree.
- **Make the call.** Done. After a career match the captain draws two or three plays and asks for the ruling, harder as the person climbs. The questions are in `data/rule-questions.json`, and what they are worth is `calls` in `data/career.json`: half a point of standing each, one at most in a go, and five ever, where a place in the team needs ten. Wrong answers and skipping cost nothing. The rule is always shown.
- **The umpire's call.** Done. In about half of matches, and never more than once, the umpire makes a call to think about. Six in ten are mistakes about a numbered rule. The rest are right, however odd they look. Play on with one tap, or appeal and say why. Calls are in `data/appeals.json`, and a test works each pitch out again from the rule book. They start after three finished matches, never come in the last innings, and can be switched off in Settings.
- **The rules round, the medal and the shirt.** Done. The pub quiz offers general knowledge or the rules, worth the same. Each round is on one section of the rule book, and so is "Test me" in the rule book itself. Three out of three ticks the section, and ticking all ten wins the Rule Book medal and an umpire's shirt in the costume box. Ticks belong to the person, so they are shared between teams. The shirt has no effect on a match, and a test makes sure of it.

## Ideas for later

- **Weather during a match.** Keith, 26 December 2026: "I also wondered whether we could do some stuff with in-game weather but perhaps that's one to come back t". Not started. Nothing on the map or inside the pubs depends on it being dry: the map takes the day, and could take the weather the same way.
