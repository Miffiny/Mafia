import { RoleFlag, Roles } from './roles.js';

export class Player {
    constructor(id, name) { this.id = id; this.name = name; this.connected = true; }
}
// Created anew per game; no roles or lives persist in Room membership.
export class PlayerGameState {
    #roleState;
    constructor(playerId, role) {
        this.playerId = playerId;
        this.alive = true;
        this.#roleState = { role, results: [], lastNightTargets: new Map() };
    }
    get role() { return this.#roleState.role; }
    get results() { return this.#roleState.results; }
    get lastNightTargets() { return this.#roleState.lastNightTargets; }
    swapRoleWith(other) {
        const previous = this.#roleState;
        this.#roleState = other.#roleState;
        other.#roleState = previous;
    }
    joinMafiaForNight() {
        if (!this.alive || !this.role.hasFlag(RoleFlag.TWO_FACED) ||
            !this.results.some(result => result.action === 'investigate' && result.isMafia)) return false;
        this.#roleState.role = Roles.mafia;
        return true;
    }
}
