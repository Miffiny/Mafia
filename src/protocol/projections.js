import { Phase } from '../domain/game.js';
import { Team } from '../domain/roles.js';
export function project(room, session) {
    const game = room.game;
    const players = room.players.map(p => ({ id: p.id, name: p.name, connected: p.connected, alive: game?.getPlayer(p.id)?.alive ?? true }));
    const state = { roomId: room.id, name: room.name, hostConnected: room.hostConnected, settings: { ...room.settings }, players,
        game: game ? { id: game.id, phase: game.phase, round: game.round, lastEliminated: [...game.lastEliminated], winner: game.winner } : null };
    if (game?.phase === Phase.VOTING) {
        state.game.ballot = { deadline: game.voteDeadline, candidates: game.voteCandidates };
    }
    if (game?.discussion) state.game.discussion = { ...game.discussion };
    if (game?.voteResult) {
        state.game.dayVotes = game.voteResult.dayVotes;
        if (game.voteResult.runoff) state.game.runoffResult = game.voteResult.runoff;
    }
    const p = session.kind === 'player' ? game?.getPlayer(session.id) : null;
    const chat = game?.chatFor(p?.playerId);
    if (chat) state.chat = chat;
    if (session.kind === 'host' || p?.alive === false || game?.phase === Phase.FINISHED) {
        state.host = { roles: game ? game.players.map(p => ({ playerId: p.playerId, roleId: p.role.id })) : [],
            canAdvance: game?.ready ?? false, revision: game?.revision ?? null,
            canStartNextNightAction: game?.canStartNextNightAction ?? false,
            currentActor: game?.current?.playerId ?? null, currentAction: game?.current?.action ?? null,
            nightProgress: game?.nightProgress ?? [],
            votedCount: game?.phase === Phase.VOTING ? game.votedCount : null };
    }
    if (session.kind === 'host') {
        state.self = { kind: 'host' };
    } else {
        state.self = { kind: 'player', playerId: session.id, roleId: p?.role.id ?? null,
            teammates: p?.role.team === Team.MAFIA ? game.players.filter(t => t.playerId !== p.playerId && t.role.team === Team.MAFIA).map(t => t.playerId) : [],
            results: p?.results.map(r => ({ ...r })) ?? [], prompt: game?.promptFor(session.id) ?? null,
            nightSubmitted: game?.hasFinishedNightActions(session.id) ?? false,
            lastNightAction: game?.lastNightActionFor(session.id) ?? null,
            voteSubmitted: game?.phase === Phase.VOTING && game.hasVoted(session.id),
            vote: game?.voteFor(session.id) ?? null };
        if (p?.role.team === Team.MAFIA) state.self.mafiaVotes = game.mafiaVotes;
        const visit = game?.visitResultFor(session.id);
        if (visit) state.self.visit = {
            targetName: room.getPlayer(visit.targetId).name,
            visitors: visit.visitors.map(id => room.getPlayer(id).name)
        };
    }
    return state;
}
