import { Game, Phase } from './game.js';
import { validateSettings, MAX_PLAYERS } from './rules.js';
import { requireThat } from './errors.js';
export class Room {
    #players = new Map();
    constructor(id, hostId, name) {
        this.id = id; this.hostId = hostId; this.name = name; this.hostConnected = true;
        this.settings = validateSettings({ mafia: 1 }); this.game = null;
    }
    get players() { return [...this.#players.values()]; }
    getPlayer(id) { return this.#players.get(id); }
    addPlayer(player) {
        requireThat(!this.game, 'NOT_IN_LOBBY');
        requireThat(this.#players.size < MAX_PLAYERS, 'ROOM_FULL');
        requireThat(!this.players.some(p => p.name.toLowerCase() === player.name.toLowerCase()), 'NAME_TAKEN');
        this.#players.set(player.id, player);
    }
    setSettings(settings) { requireThat(!this.game, 'NOT_IN_LOBBY'); this.settings = validateSettings(settings); }
    start() {
        requireThat(!this.game, 'GAME_EXISTS');
        requireThat(this.players.every(p => p.connected), 'PLAYER_DISCONNECTED');
        this.game = new Game(this.players, this.settings);
    }
    reset() { requireThat(this.game?.phase === Phase.FINISHED, 'GAME_NOT_FINISHED'); this.game = null; }
    remove(id) { requireThat(!this.game, 'NOT_IN_LOBBY'); requireThat(this.#players.delete(id), 'PLAYER_NOT_FOUND'); }
}
