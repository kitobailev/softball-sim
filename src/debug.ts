import squad from '../data/basemakers.json';
import teamData from '../data/teams.json';
import history from '../data/history.json';
import text from '../data/text.json';
import { matchTuning, tuning } from './sim/config';
import { Match } from './sim/match';
import * as facts from './sim/facts';
import * as season from './sim/season';
import * as edition from './sim/edition';
import * as events from './sim/events';
import * as prep from './sim/prep';
import * as readyScreens from './ui/readyScreen';
import * as afterScreens from './ui/afterScreens';
import * as legends from './sim/legends';
import * as legendScreens from './ui/legendScreens';
import * as medals from './sim/medals';
import * as medalScreens from './ui/medalScreens';
import * as career from './sim/career';
import * as careerScreens from './ui/careerScreens';
import * as pub from './sim/pub';
import * as team from './sim/team';
import * as looksScreen from './ui/looksScreen';
import * as screens from './ui/screens';
import * as teamScreens from './ui/teamScreens';
import * as seasonScreens from './ui/seasonScreens';

/** For tests only: enough to build any screen on purpose, instead of waiting for a season that happens to reach it. */
export const parts = { tuning, matchTuning, facts, teams: teamData.teams, history, text, squad, Match, season, team, edition, events, prep, career, careerScreens, pub, medals, medalScreens, legends, legendScreens, afterScreens, readyScreens, looksScreen, fields: matchTuning.alignments, screens, seasonScreens, teamScreens };
