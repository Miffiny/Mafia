import { requireThat } from '../domain/errors.js';
// Closed schema: payloads cannot carry arbitrary actorId, permissions, methods, etc.
const string = (min,max) => v => typeof v === 'string' && v.trim().length >= min && v.length <= max;
const id = string(1, 128);
const target = v => v === null || id(v);
const gameRevision = { gameId: id, revision: v => Number.isSafeInteger(v) && v >= 0 };
const settings = v => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 16;
const schemas = new Map(Object.entries({
    'room.create': { name: string(1, 64) },
    'room.join': { roomId: id, name: string(1, 32) },
    'session.resume': { token: string(32, 128) },
    'room.settings': { settings },
    'room.remove': { playerId: id },
    'game.start': {}, 'game.reset': {},
    'game.finish': { gameId: id },
    'game.advance': gameRevision,
    'night.next': gameRevision,
    'night.submit': { gameId: id, promptId: id, targetId: target },
    'vote.submit': { gameId: id, voteId: id, targetId: target },
    'chat.send': {
        gameId: id,
        round: v => Number.isSafeInteger(v) && v > 0,
        channel: v => v === 'day' || v === 'mafia',
        text: string(1, 400)
    }
}));
function exact(value, schema) {
    return value !== null && typeof value === 'object' && !Array.isArray(value) &&
        Object.keys(value).length === Object.keys(schema).length &&
        Object.entries(schema).every(([key, check]) => Object.hasOwn(value,key) && check(value[key]));
}
export function parseCommand(raw) {
    requireThat(exact(raw, { type: id, payload: v => v !== null && typeof v === 'object' }), 'INVALID_COMMAND');
    const schema = schemas.get(raw.type);
    requireThat(schema, 'UNKNOWN_COMMAND');
    requireThat(exact(raw.payload, schema), 'INVALID_PAYLOAD');
    return raw;
}
