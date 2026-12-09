// A role is immutable data; actions are registered separately.
export const Team = Object.freeze({ CIVILIAN: 'civilian', MAFIA: 'mafia', SOLO: 'solo' });
export const RoleFlag = Object.freeze({
    CIVILIAN: 1, MAFIA: 2, DETECTIVE: 4, DOCTOR: 8, DON: 16, MANIAC: 32,
    NO_CONSECUTIVE_TARGET: 64, LOVER: 128, IMMORTAL: 256, TWO_FACED: 512
});
export const Ability = Object.freeze({ KILL: 1, INVESTIGATE: 2, PROTECT: 4, CHECK_DETECTIVE: 8, GIVE_ALIBI: 16, VISIT: 32, SWAP_ROLES: 64 });
export class Role {
    constructor(id, team, flags, abilities, nightActions = []) {
        Object.assign(this, { id, team, flags, abilities });
        this.nightActions = Object.freeze(nightActions.map(action => Object.freeze({ ...action })));
        Object.freeze(this);
    }
    hasFlag(flag) { return (this.flags & flag) === flag; }
    hasAbility(flag) { return (this.abilities & flag) === flag; }
}
const T = Team, F = RoleFlag, A = Ability;
const mafiaKill = { action: 'kill', order: 0 };
export const Roles = Object.freeze({
    mafia: new Role('mafia', T.MAFIA, F.MAFIA, A.KILL, [mafiaKill]),
    detective: new Role('detective', T.CIVILIAN, F.CIVILIAN | F.DETECTIVE, A.INVESTIGATE, [
        { action: 'investigate', order: 1 }
    ]),
    doctor: new Role('doctor', T.CIVILIAN, F.CIVILIAN | F.DOCTOR | F.NO_CONSECUTIVE_TARGET, A.PROTECT, [
        { action: 'protect', order: 2 }
    ]),
    don: new Role('don', T.MAFIA, F.MAFIA | F.DON, A.CHECK_DETECTIVE | A.KILL, [
        mafiaKill, { action: 'checkDetective', order: 3 }
    ]),
    maniac: new Role('maniac', T.SOLO, F.MANIAC, A.KILL, [{ action: 'kill', order: 4 }]),
    lover: new Role('lover', T.CIVILIAN, F.CIVILIAN | F.LOVER | F.NO_CONSECUTIVE_TARGET, A.GIVE_ALIBI, [
        { action: 'giveAlibi', order: 5 }
    ]),
    homeless: new Role('homeless', T.CIVILIAN, F.CIVILIAN, A.VISIT, [{ action: 'visit', order: 6 }]),
    immortal: new Role('immortal', T.CIVILIAN, F.CIVILIAN | F.IMMORTAL, 0),
    twoFaced: new Role('twoFaced', T.CIVILIAN, F.CIVILIAN | F.TWO_FACED, A.INVESTIGATE, [{ action: 'investigate', order: 1 }]),
    thief: new Role('thief', T.CIVILIAN, F.CIVILIAN, A.SWAP_ROLES, [{ action: 'swapRoles', order: 7, evenNightsOnly: true }]),
    civilian: new Role('civilian', T.CIVILIAN, F.CIVILIAN, 0)
});
