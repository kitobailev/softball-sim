import squad from '../data/basemakers.json';
import teamData from '../data/teams.json';
import history from '../data/history.json';
import text from '../data/text.json';
import { Match } from './sim/match';
import * as season from './sim/season';
import * as edition from './sim/edition';
import * as events from './sim/events';
import * as team from './sim/team';
import * as screens from './ui/screens';
import * as seasonScreens from './ui/seasonScreens';

/** For tests only: enough to build any screen on purpose, instead of waiting for a season that happens to reach it. */
export const parts = { teams: teamData.teams, history, text, squad, Match, season, team, edition, events, screens, seasonScreens };
