import { randomBytes, randomUUID } from 'node:crypto';
import { requireThat } from '../domain/errors.js';
export class SessionManager {
    #tokens = new Map(); #connections = new Map();
    create(roomId, kind, connectionId, id = randomUUID()) {
        requireThat(!this.#connections.has(connectionId), 'ALREADY_AUTHENTICATED');
        const session = { id, roomId, kind, token: randomBytes(32).toString('base64url'), connectionId };
        this.#tokens.set(session.token, session); this.#connections.set(connectionId, session); return session;
    }
    get(connectionId) { return this.#connections.get(connectionId); }
    resume(token, connectionId) {
        requireThat(!this.get(connectionId), 'ALREADY_AUTHENTICATED');
        const s = this.#tokens.get(token); requireThat(s, 'INVALID_SESSION');
        if (s.connectionId !== null) this.#connections.delete(s.connectionId);
        s.connectionId = connectionId; this.#connections.set(connectionId, s); return s;
    }
    disconnect(connectionId) {
        const s = this.get(connectionId);
        if (s) { this.#connections.delete(connectionId); s.connectionId = null; }
        return s;
    }
    inRoom(roomId) { return [...this.#tokens.values()].filter(s => s.roomId === roomId); }
    revoke(roomId, id) {
        for (const s of this.inRoom(roomId)) if (s.id === id) { this.#tokens.delete(s.token); if (s.connectionId !== null) this.#connections.delete(s.connectionId); }
    }
    revokeRoom(roomId) { for (const s of this.inRoom(roomId)) this.revoke(roomId, s.id); }
}
