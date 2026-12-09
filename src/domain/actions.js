import { Ability, RoleFlag, Team } from './roles.js';
import { requireThat } from './errors.js';
import { plurality } from './rules.js';
// Handlers are pure: validate / return an effect. Only Game commits effects.
const definitions = new Map([
    ['kill', { ability: Ability.KILL, allowed: (a,t) => a.role.team === Team.MAFIA ? t.role.team !== Team.MAFIA : a.role.hasFlag(RoleFlag.MANIAC),
        effect: (a,t) => ({ kind: a.role.team === Team.MAFIA ? 'mafiaKill' : 'soloKill', targetId: t.playerId }) }],
    ['investigate', { ability: Ability.INVESTIGATE, effect: (a,t) => ({ kind: 'result', targetId: t.playerId, isMafia: t.role.team === Team.MAFIA }) }],
    ['protect', { ability: Ability.PROTECT, self: true, effect: (a,t) => ({ kind: 'protect', targetId: t.playerId }) }],
    ['giveAlibi', { ability: Ability.GIVE_ALIBI,
        effect: (actor, target) => ({ kind: 'alibi', loverId: actor.playerId, targetId: target.playerId }) }],
    ['checkDetective', { ability: Ability.CHECK_DETECTIVE, effect: (a,t) => ({ kind: 'result', targetId: t.playerId, isDetective: t.role.hasFlag(RoleFlag.DETECTIVE) }) }],
    ['visit', { ability: Ability.VISIT,
        effect: (actor, target) => ({ kind: 'visit', playerId: actor.playerId, targetId: target.playerId }) }],
    ['swapRoles', { ability: Ability.SWAP_ROLES,
        effect: (actor, target) => ({ kind: 'swapRoles', playerId: actor.playerId, targetId: target.playerId }) }]
]);
export function targetAllowed(action, actor, target) {
    const d = definitions.get(action);
    if (actor.role.hasFlag(RoleFlag.NO_CONSECUTIVE_TARGET) &&
        actor.lastNightTargets.get(action) === target.playerId) return false;
    return !!d && actor.alive && actor.role.hasAbility(d.ability) && target.alive &&
        (d.self || actor.playerId !== target.playerId) && (!d.allowed || d.allowed(actor,target));
}
export function executeAction(action, actor, target) {
    const d = definitions.get(action);
    requireThat(d && actor.role.hasAbility(d.ability), 'ACTION_FORBIDDEN');
    if (target === null) return { kind: 'skip' };
    requireThat(targetAllowed(action, actor, target), 'INVALID_TARGET');
    return d.effect(actor, target);
}
export function resolveNight(effects, immune = new Set()) {
    const mafiaVictim = plurality(effects.filter(e => e.kind === 'mafiaKill').map(e => e.targetId));
    const victims = new Set(effects.filter(e => e.kind === 'soloKill').map(e => e.targetId));
    if (mafiaVictim !== null) victims.add(mafiaVictim);
    for (const playerId of immune) victims.delete(playerId);
    const alibis = new Map();
    for (const effect of effects) {
        if (effect.kind === 'protect' || effect.kind === 'alibi') victims.delete(effect.targetId);
        if (effect.kind === 'alibi') alibis.set(effect.loverId, effect.targetId);
    }

    // Linked deaths follow surviving attacks and can reach another Lover.
    // The Set visits newly added victims once, including when links form a cycle.
    for (const victim of victims) {
        const linkedTarget = alibis.get(victim);
        if (linkedTarget !== undefined && !immune.has(linkedTarget)) victims.add(linkedTarget);
    }
    return [...victims];
}
