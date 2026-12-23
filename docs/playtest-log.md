# Play-test log

Newest first.

## Questions for Keith

Each has a neutral default in the game for now.

- **Teams level on points:** what splits them? The game uses the match between them, then run difference, runs scored and drawing lots.
- **Knockout ties:** the pattern for the Plate and Shield is worked out from the Cup's. Is it right?
- **Losers of the Cup last 16:** their competition is called "Second chance" in the game, so that no sponsor is named. What should it be called?
- **League draw:** season 1 uses the real 2026 leagues, and later seasons are drawn at random. Is that what you want?
- **Difficulty:** knockout opponents get stronger each round when you play by hand. Does the final feel hard but fair?
- **Reports:** is the tone right, and is anyone uncomfortable with what is said in their name? The magazine interview and Dr Dan's column are made up, and the interview says so.
- **Full team talk:** how strong should the language get when that setting is on? It is not built.
- **Sound:** do the tunes and effects sound right? They have been measured but nobody has listened to them.
- **High scores:** played well by hand, matches can reach 40 or 50 runs. Too many?
- **Final boss:** happy with the Mind Mavericks appearing after a Cup win, and with their note?
- **Pub:** your notes say bright green, and a July 2025 photo shows dark green. Drawn dark. Which is it?
- **Regent's Park:** is the pitch near the Hub, and which way does it face?
- **Hyde Park and Regent's Park:** every team photo looked at so far is from a finals day or the pub, so there is nothing to check these two against. The red-brick skyline at Regent's Park has no source behind it. Do you have a photo of either pitch?
- **Office and Finsbury Park:** do they look right? Finsbury was redrawn on 23 December from team photos.
- **2023 Plate final:** what was the score?
- **Andy, Harry and Kate:** which positions do they play?
- **Veterans:** who should be on the list?
- **Players' looks:** descriptions from each person, when they are ready.

## 22 December 2026: art stage, Keith

- **Art:** start now, more detailed and sharper. Player descriptions will follow over time.
- **Places:** at least Hyde Park, Regent's Park and Finsbury Park, plus the office and the pub. All drawn.

## 22 December 2026: full match, Keith

- **Gameplay:** pretty good across the board.
- **Landscape:** chosen over portrait after comparing mock-ups. Controls now use two thumbs.
- **Looks:** wants it far more detailed and interesting. A proper art stage comes next, before the season.
- **Goalposts:** remove them, and get Arty off the pitch. Done.

## 22 December 2026: stage 2 requests, Keith

- **Fielding only the key moments:** fine for now, a whole innings would take too long.
- **Tactical fields:** wanted at some point. Positions already live in `alignments` in `data/match.json`. Planned for stage 4.
- **Skills:** show them visually on a three-point scale, as well as or instead of the titles. Done.
- **Opposition:** detail does not matter while building.

Measured with a scripted player that times most swings well: matches last about 6 to 13 minutes, longest when one side runs away with it. Check against real play.

## 22 December 2026: stage 1, Keith

- **Swing timing:** about right, from a small sample. Left alone.
- **Pitch speed:** slightly too slow. Pitches now arrive about 11% sooner (`slowdown` 1.35 to 1.2 in `data/at-bat.json`).
- **Bunting with one thumb:** OK. Works, but has room to improve.
- **New player hits the ball within a minute:** yes.
