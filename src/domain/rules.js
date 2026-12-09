import { randomInt } from 'node:crypto';
import { Roles, Team } from './roles.js';
import { requireThat } from './errors.js';
export const MAX_PLAYERS = 32;
export function validateSettings(settings) {
    requireThat(settings && typeof settings === 'object' && !Array.isArray(settings), 'INVALID_SETTINGS');
    const result = {};
    for (const [id, count] of Object.entries(settings)) {
        if (id === 'tieBreakVote') {
            requireThat(typeof count === 'boolean', 'INVALID_SETTINGS');
            result.tieBreakVote = count;
            continue;
        }
        requireThat(Object.hasOwn(Roles, id) && id !== 'civilian', 'UNKNOWN_ROLE');
        requireThat(Number.isInteger(count) && count >= 0 && count <= MAX_PLAYERS, 'INVALID_ROLE_COUNT');
        result[id] = count;
    }
    return Object.freeze(result);
}
export function distributeRoles(settings, count, rng = randomInt) {
    const roleCounts = Object.entries(validateSettings(settings)).filter(([id]) => id !== 'tieBreakVote');
    const deck = roleCounts.flatMap(([id, n]) => Array(n).fill(Roles[id]));
    requireThat(count >= 2 && count <= MAX_PLAYERS && deck.length <= count, 'INVALID_PLAYER_COUNT');
    requireThat(deck.some(r => r.team === Team.MAFIA), 'MAFIA_REQUIRED');
    requireThat(deck.length < count || deck.some(r => r.team === Team.CIVILIAN), 'CIVILIAN_REQUIRED');
    while (deck.length < count) deck.push(Roles.civilian);
    for (let i = deck.length - 1; i > 0; --i) {
        const j = rng(i + 1);
        [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
}
// Abstentions are excluded from the tally.
export function pluralityLeaders(values) {
    const counts = new Map();
    for (const v of values) if (v !== null) counts.set(v, (counts.get(v) ?? 0) + 1);
    let leaders = [], max = 0;
    for (const [id, n] of counts) {
        if (n > max) { leaders = [id]; max = n; }
        else if (n === max) leaders.push(id);
    }
    return leaders;
}

export function plurality(values) {
    const leaders = pluralityLeaders(values);
    return leaders.length === 1 ? leaders[0] : null;
}
