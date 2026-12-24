# Game design

## In one paragraph

The London Charity Softball League on a phone: 48 charity teams, eight leagues, three parks and one long summer of evenings after work. Take a team from April friendlies to finals night at Finsbury Park. Matches are quick, warm and slightly chaotic, and what happens around them matters as much as the score.

The league, parks, rules, events and seasons belong to everyone. A team can also have an **edition**: its own squad, kit, mascot, office, pub, legends, traits, history and report wording. The first is the **Basemakers Edition**, made for the real team. It should make a Basemaker laugh in the first minute and still be on their phone in August. A team with no edition still gets the whole game, with a made-up squad and general versions of everything else.

In time, anyone should be able to play as any team. That is the last stage of the [build plan](build-plan.md).

## Principles

1. **One good at bat first.** If hitting the ball is not fun, nothing else matters.
2. **Kind by design.** Players differ in style, not worth.
3. **Everything feeds the match report.** If something funny happens, the game remembers it.
4. **Place matters.** Each park looks and plays differently.
5. **Short sessions.** A match takes five to eight minutes and can be paused at any time.

## Modes

- **Quick match:** any two teams, any park.
- **Manager:** run your team for a season. In the Basemakers Edition, that is the Basemakers. Availability, line-ups, substitutions and Vibes. Matches can be played or simulated.
- **Career:** create a new starter, train, earn a place, and one day be lifted as Catch of the Day. The captain picks the team, and you bat only for yourself, so a match takes one to three minutes.

All three use the same match engine.

## The weekly loop

1. **Office:** who is available, messages from the opposition captain, pre-match events.
2. **Training:** one or two drills of about 20 seconds each.
3. **Park:** snacks, drinks, tunes, optional costume, line-up on the clipboard, then the match.
4. **Team photo:** the opposition choose the MVP, who is held up sideways like a caught fish. The player chooses the opposition's MVP in return.
5. **Pub:** mentoring, mini-games, Monday quiz.
6. **Match report:** generated and saved to the season album.

## Playing a match

| Action | Control | Skills used |
| --- | --- | --- |
| Bat | Drag to aim, tap to swing. Do nothing to leave the pitch | Contact, Power, Discipline |
| Bunt | Hold instead of tapping | Contact |
| Pitch | Hold, slide left or right to aim, let go in the gold on an arc meter. Gold goes where it was aimed, every time. Legal arc is 6 to 12 feet | Pitching |
| Field | Nearest fielder runs automatically. Tap to catch, tap a base to throw | Catching, Throwing, Speed |
| Run | Tap to send a runner, with a clear risk cue | Speed |

- The camera sits low behind home plate and looks past the batter to the outfield.
- Real scores are high. League teams averaged 14.5 runs a match in 2026, so expect plenty of hits.
- The player bats for everyone, and unless they choose otherwise only fields the key moments: up to two an innings, such as bases loaded, a tight finish or a high ball. The rest of the opposition's innings goes by as quick commentary. This keeps matches short.
- "Every batter" fields the whole innings by hand instead. It is offered next to Simulate, between innings and during a match, counts from the next batter, and is remembered.
- Later: tactical fields, such as outfield deep, infield in, or shaded to one side. Each is a new entry in `alignments` in `data/match.json`.
- Offer three difficulty levels: Friendly, League and Finals Night.
- Always show the count, outs, innings, score and runners.
- Running, catches and fouls follow the league's own rules, which are in `data/rulebook.json`. A catch stops play and sends runners back, a foul can be caught, and nobody sets off again after stopping. A button that would do nothing is greyed out, and a runner's says why.

## Skills

Seven skills, defined in `data/skills.json`. Everyone starts with 35 points in total. Skills never fall. The game shows each skill as one, two or three blocks, with a title such as "Scenic route" or "Victoria line" for Speed, and keeps the numbers hidden. Each player also has one signature trait in `data/basemakers.json`.

Short dips from heat or a late night affect the whole team and wear off.

## Legends and veterans

Data is in `legends` and `legendRules` in `data/basemakers.json`.

- **Legends** are former players. Each is unlocked by a team moment, such as a first double play, and arrives with a short "old face" scene.
- **Rachel** is the top legend: MVP of the whole league in 2023, across all teams. She is brilliant at everything, so she is the one exception to the 35-point rule: 10 in every skill, any position, and one rewind of a play per match. Unlock her by reaching a final, or with the secret code on the title screen in `legendRules.secretCode`: the office picture is the diamond, with the right cat as first, the doorway as second, the left cat as third and Arty as home. Nothing marks them, and a correct tap only makes something glint. She gets the grandest entrance.
- **Guest spot:** one legend can join a friendly or league match. Knockout matches are for the current squad.
- **Veterans** are long-serving current players. They stay in the squad as normal and can also mentor.
- **Mentoring:** a veteran or legend at the pub passes on one tip a week in one of their best skills.
- **Old Faces match:** a preseason game at Regent's Park between the current squad and the legends and veterans.
- Never make jokes about age or fitness. The tone is "look who's here".

Maddy returns for 2027 as a mainstay, so automatic selection always picks her when she is available.

## Vibes

A shared morale meter with Arty's face on it. Values are in `data/vibes.json`. Snacks, tunes, catches, costumes and pub trips raise it. Poor turnout and disputed calls lower it. Dropped catches and wild swings go into the blooper reel and raise it. A full meter unlocks one slow-motion catch.

## Places

Details and palettes are in `data/venues.json`.

- **Regent's Park:** gentle start. Flat grass, shady trees, low golden sun that hides high balls.
- **Hyde Park:** most of the season. The ground changes from Green to Patchy to the Tundra, when balls run fast and bounce high.
- **Finsbury Park:** the final only. Clay, netting, gazebos and a crowd. It should feel like a different game.
- **Office and pub:** simple illustrated hubs with a few things to tap.

## Team rituals

- **Maximum softball:** the season objective, shown as a progress bar.
- **Beamers:** home runs.
- **No calling by committee:** too many base callers confuse the runner.
- **Spooky Ghost:** a player who fields for both sides when numbers are short.
- **Fines committee:** light-hearted fines that pay for snacks.
- **Walk at the captain's pace:** reach the park within 13.5 minutes.
- **Victory brandy:** save it for the final.
- **Chicken:** a clucking elimination game at the pub.

## Match reports

Formats are in `data/report-formats.json`. Each is filled from a log of real match events, so a report never claims something that did not happen. Export as an image for the team chat. Text is mild by default, with an optional "full team talk" setting.

- **The story comes first.** `src/sim/story.ts` works out the lead after each half innings, the innings that turned it, the play that decided it and what sort of match it was. The report then tells it in that order, and its tone follows the result.
- **Plain and warm.** It should read like a message from a teammate the next morning, with a joke or two at most. A line that could be about any match does not belong. Each format has its own voice.
- **What it means.** The end says where the result leaves our season, worked out from the matches before it.
- **Pictures.** Two or three moments from that match, painted with the same players, park, light and kit, each placed where the story reaches it, with a caption that states only what happened. A line score sits under the first. They are painted in the background, and never saved, only what they should show.
- **Older reports** keep their words and gain pictures from the saved match.

Samples are in [report-samples.md](report-samples.md).

## Look and sound

- 16-bit pixel art, warm evening light, long shadows that lengthen as innings pass.
- White pinstripe shirt, red sleeves, navy shoulders, red softball crest.
- Original chiptune music. The team's real playlist can be linked, not included.
- Text large enough to read outdoors. Never rely on colour alone. Support reduced motion and mute.
