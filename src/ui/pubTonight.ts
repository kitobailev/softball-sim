import { pubFor } from '../sim/edition';
import { us } from '../state/team';

let from: string | null = null;
/** Where the last match was, as that decides the pub. null is for a night with no match before it. */
export const comeFrom = (venue: string | null) => void (from = venue);
export const pubTonight = () => pubFor(us(), from);
