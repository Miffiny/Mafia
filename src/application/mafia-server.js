import { randomUUID, randomBytes } from 'node:crypto';
import { Room } from '../domain/room.js';
import { Player } from '../domain/player.js';
import { requireThat, GameError } from '../domain/errors.js';
import { Phase } from '../domain/game.js';
import { parseCommand } from '../protocol/commands.js';
import { project } from '../protocol/projections.js';
import { SessionManager } from './session-manager.js';
// Transport-independent application. All commands execute synchronously, with no await between validation and mutation.
export class MafiaServer {
    #rooms = new Map(); #sessions = new SessionManager(); #last = new Map(); #emptySince = new Map();
    #timers = new Map();
    #handlers = new Map([
        ['room.create', (c,p) => this.#create(c,p)], ['room.join', (c,p) => this.#join(c,p)],
        ['session.resume', (c,p) => this.#resume(c,p)],
        ['room.settings', (c,p) => this.#host(c,r => r.setSettings(p.settings))],
        ['room.remove', (c,p) => this.#host(c, room => {
            room.remove(p.playerId);
            const session = this.#sessions.inRoom(room.id).find(s => s.id === p.playerId);
            this.#sessions.revoke(room.id, p.playerId);
            if (session?.connectionId != null) {
                this.#last.delete(session.connectionId);
                this.publish(session.connectionId, null);
            }
        })],
        ['game.start', c => this.#host(c,r => r.start())],
        ['game.finish', (connectionId, payload) => this.#host(connectionId, room => {
            const game = this.#game(room, payload);
            requireThat(game.phase !== Phase.FINISHED, 'NO_ACTIVE_GAME');
            game.finish();
        })],
        ['game.reset', c => this.#host(c,r => r.reset())],
        ['game.advance', (c,p) => this.#host(c,r => this.#gameAtRevision(r,p).advance())],
        ['night.next', (c,p) => this.#host(c,r => this.#gameAtRevision(r,p).startNextNightAction())],
        ['night.submit', (c,p) => this.#player(c,(r,s) => this.#game(r,p).submitNight(s.id,p.promptId,p.targetId))],
        ['vote.submit', (c,p) => this.#player(c,(r,s) => this.#game(r,p).submitVote(s.id,p.voteId,p.targetId))],
        ['chat.send', (c,p) => this.#player(c,(r,s) => this.#game(r,p).sendChat(s.id,p))]
    ]);
    constructor({ publish = () => {}, maxRooms = 32 } = {}) { this.publish = publish; this.maxRooms = maxRooms; }
    hasRoom(id) { return this.#rooms.has(id); }
    #auth(c) { const s = this.#sessions.get(c); requireThat(s, 'UNAUTHENTICATED'); return s; }
    #host(c, fn) { const s = this.#auth(c); requireThat(s.kind === 'host', 'HOST_REQUIRED'); const r = this.#rooms.get(s.roomId); fn(r); return { room: r }; }
    #player(c, fn) { const s = this.#auth(c); requireThat(s.kind === 'player', 'PLAYER_REQUIRED'); const r = this.#rooms.get(s.roomId); fn(r,s); return { room: r }; }
    #game(r,p) { requireThat(r.game && r.game.id === p.gameId, 'STALE_GAME'); return r.game; }
    #gameAtRevision(room, payload) {
        const game = this.#game(room, payload);
        requireThat(game.revision === payload.revision, 'STALE_REVISION');
        return game;
    }
    #credentials(s) { return { roomId: s.roomId, participantId: s.id, kind: s.kind, token: s.token }; }
    #create(c,p) {
        requireThat(!this.#sessions.get(c), 'ALREADY_AUTHENTICATED');
        requireThat(this.#rooms.size < this.maxRooms, 'ROOM_LIMIT');
        const roomId = randomBytes(12).toString('base64url'), hostId = randomUUID();
        const r = new Room(roomId,hostId,p.name.trim()); this.#rooms.set(roomId,r);
        const s = this.#sessions.create(roomId,'host',c,hostId); return { room:r, data:this.#credentials(s) };
    }
    #join(c,p) {
        requireThat(!this.#sessions.get(c), 'ALREADY_AUTHENTICATED');
        const r = this.#rooms.get(p.roomId); requireThat(r,'ROOM_NOT_FOUND');
        const player = new Player(randomUUID(),p.name.trim()); r.addPlayer(player);
        const s = this.#sessions.create(r.id,'player',c,player.id); this.#emptySince.delete(r.id); return { room:r, data:this.#credentials(s) };
    }
    #resume(c,p) {
        const s = this.#sessions.resume(p.token,c), r = this.#rooms.get(s.roomId);
        this.#last.delete(c); // force full snapshot on new connection
        if (s.kind === 'host') r.hostConnected = true; else r.getPlayer(s.id).connected = true;
        this.#emptySince.delete(r.id); return { room:r, data:this.#credentials(s) };
    }
    dispatch(connectionId, raw) {
        let result;
        try {
            this.prune();
            const cmd = parseCommand(raw), handler = this.#handlers.get(cmd.type);
            const session = this.#sessions.get(connectionId);
            const room = this.#rooms.get(session?.roomId);
            if (this.#expireTimers(room)) this.#publishRoom(room);
            requireThat(handler, 'UNKNOWN_COMMAND'); result = handler(connectionId,cmd.payload);
        } catch (e) {
            if (!(e instanceof GameError)) throw e;
            return { ok:false, error:e.code };
        }
        this.#publishRoom(result.room);
        return { ok:true, data:result.data ?? null };
    }
    #publishRoom(r) {
        this.#expireTimers(r);
        this.#scheduleTimer(r);
        for (const s of this.#sessions.inRoom(r.id)) {
            if (s.connectionId === null) continue;
            const state = project(r,s), encoded = JSON.stringify(state);
            if (this.#last.get(s.connectionId) !== encoded) {
                this.#last.set(s.connectionId,encoded);
                if (state.game?.ballot || state.game?.discussion) state.serverTime = Date.now();
                this.publish(s.connectionId,state);
            }
        }
    }
    #expireTimers(room) {
        return room?.game?.expireDiscussion() || room?.game?.expireVote();
    }
    #clearTimer(roomId) {
        clearTimeout(this.#timers.get(roomId)?.timer);
        this.#timers.delete(roomId);
    }
    #scheduleTimer(room) {
        const deadline = room.game?.deadline;
        const scheduled = this.#timers.get(room.id);
        if (scheduled?.deadline === deadline && deadline != null) return;
        this.#clearTimer(room.id);
        if (deadline == null) return;
        const timer = setTimeout(() => {
            this.#timers.delete(room.id);
            this.#publishRoom(room);
        }, Math.max(0, deadline - Date.now()));
        timer.unref();
        this.#timers.set(room.id, { timer, deadline });
    }
    disconnect(c) {
        this.#last.delete(c); const s = this.#sessions.disconnect(c); if (!s) return;
        const r = this.#rooms.get(s.roomId);
        if (s.kind === 'host') r.hostConnected = false; else r.getPlayer(s.id).connected = false;
        if (this.#sessions.inRoom(r.id).every(s => s.connectionId === null)) this.#emptySince.set(r.id,Date.now());
        this.#publishRoom(r);
    }
    prune(now = Date.now()) {
        for (const [id,since] of this.#emptySince) if (now - since >= 60 * 60 * 1000) {
            this.#clearTimer(id);
            this.#rooms.delete(id); this.#sessions.revokeRoom(id); this.#emptySince.delete(id);
        }
    }
}
