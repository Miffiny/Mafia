import { randomUUID } from 'node:crypto';
import { PlayerGameState } from './player.js';
import { RoleFlag, Team } from './roles.js';
import { distributeRoles, pluralityLeaders } from './rules.js';
import { executeAction, resolveNight, targetAllowed } from './actions.js';
import { requireThat } from './errors.js';
export const Phase = Object.freeze({
    NIGHT: 'night', NIGHT_RESULTS: 'night-results', DAY: 'day',
    VOTING: 'voting', VOTE_RESULTS: 'vote-results', FINISHED: 'finished'
});
const VOTE_DURATION_MS = 20_000;
const SPEECH_DURATION_MS = 10_000;
const DISCUSSION_DURATION_MS = 90_000;
const KEEP_BOTH = 'keep-both';
const ELIMINATE_BOTH = 'eliminate-both';
const CHAT_HISTORY_LIMIT = 50;

export class Game {
    #players; #queue = []; #current = null; #effects = []; #votes = new Map(); #voteId = null;
    #voteDeadline = null; #voteCandidates = []; #tieBreakVote;
    #firstBallotVotes = null; #voteResult = null;
    #completedNightActions = [];
    #visitResults = new Map();
    #chat = { day: [], mafia: [] };
    #nextMessageId = 1;
    #speakers = [];
    #discussion = null;
    constructor(players, settings, rng) {
        this.id = randomUUID(); this.round = 0; this.revision = 0; this.lastEliminated = [];
        this.winner = null;
        const deck = distributeRoles(settings, players.length, rng);
        this.#tieBreakVote = settings.tieBreakVote === true;
        this.#players = new Map(players.map((p,i) => [p.id, new PlayerGameState(p.id, deck[i])]));
        this.#startDay();
    }
    get players() { return [...this.#players.values()]; } // trusted domain / projection only
    getPlayer(id) { return this.#players.get(id); }
    chatFor(playerId) {
        const player = this.getPlayer(playerId);
        if (this.phase === Phase.DAY) {
            return { channel: 'day', canSend: Boolean(player), messages: [...this.#chat.day] };
        }
        if (this.phase === Phase.NIGHT && player?.alive && player.role.team === Team.MAFIA) {
            return { channel: 'mafia', canSend: true, messages: [...this.#chat.mafia] };
        }
        return null;
    }
    sendChat(playerId, { round, channel, text }) {
        const chat = this.chatFor(playerId);
        requireThat(round === this.round && chat?.channel === channel && chat.canSend, 'CHAT_UNAVAILABLE');
        const messages = this.#chat[channel];
        messages.push({ id: this.#nextMessageId++, playerId, text: text.trim() });
        if (messages.length > CHAT_HISTORY_LIMIT) messages.shift();
    }
    get current() { return this.#current; }
    get voteId() { return this.#voteId; }
    get voteDeadline() { return this.#voteDeadline; }
    get discussion() { return this.#discussion; }
    get deadline() { return this.#discussion?.deadline ?? this.#voteDeadline; }
    get voteCandidates() { return [...this.#voteCandidates]; }
    get voteResult() { return this.#voteResult; }
    get votedCount() { return this.#votes.size; }
    visitResultFor(id) {
        return this.phase === Phase.DAY ? this.#visitResults.get(id) : undefined;
    }
    get dayVotes() {
        return [...this.#votes]
            .filter(([, targetId]) => targetId !== null)
            .map(([playerId, targetId]) => ({ playerId, targetId }));
    }
    hasVoted(id) { return this.#votes.has(id); }
    lastNightActionFor(id) {
        if (this.phase !== Phase.NIGHT) return null;
        const action = this.#completedNightActions.findLast(action => action.playerId === id);
        return action ? { action: action.action, targetId: action.targetId } : null;
    }
    get mafiaVotes() {
        if (this.phase !== Phase.NIGHT) return [];
        return this.#completedNightActions
            .filter(({ playerId, action, targetId }) =>
                action === 'kill' && targetId !== null && this.getPlayer(playerId).role.team === Team.MAFIA)
            .map(({ playerId, targetId }) => ({ playerId, targetId }));
    }
    hasFinishedNightActions(id) {
        return this.phase === Phase.NIGHT &&
            this.#completedNightActions.some(action => action.playerId === id) &&
            this.#current?.playerId !== id &&
            !this.#queue.some(action => action.playerId === id);
    }
    get nightProgress() {
        if (this.phase !== Phase.NIGHT) return [];
        return [
            ...this.#completedNightActions.map(({ playerId, action, targetId }) => ({ playerId, action, targetId, status: 'done' })),
            ...(this.#current ? [{ playerId: this.#current.playerId, action: this.#current.action, status: 'current' }] : []),
            ...this.#queue.map(({ playerId, action }) => ({ playerId, action, status: 'pending' }))
        ];
    }
    get canStartNextNightAction() {
        return this.phase === Phase.NIGHT && this.#current === null && this.#queue.length > 0;
    }
    get ready() {
        if (this.phase === Phase.NIGHT) return this.#current === null && this.#queue.length === 0;
        if (this.phase === Phase.VOTING) return this.#voteDeadline === null;
        return this.phase === Phase.DAY || this.phase === Phase.NIGHT_RESULTS || this.phase === Phase.VOTE_RESULTS;
    }
    #startDay() {
        this.phase = Phase.DAY;
        this.round++;
        this.#speakers = this.players.filter(player => player.alive).map(player => player.playerId);
        this.#nextSpeaker(Date.now());
    }
    #nextSpeaker(start) {
        const speakerId = this.#speakers.shift() ?? null;
        this.#discussion = { speakerId, deadline: start + (speakerId === null ? DISCUSSION_DURATION_MS : SPEECH_DURATION_MS) };
    }
    expireDiscussion(now = Date.now()) {
        const deadline = this.#discussion?.deadline;
        if (deadline == null || deadline > now) return false;
        while (this.#discussion.deadline !== null && this.#discussion.deadline <= now) {
            if (this.#discussion.speakerId === null) this.#discussion = { speakerId: null, deadline: null };
            else this.#nextSpeaker(this.#discussion.deadline);
        }
        return true;
    }
    #startNight() {
        this.phase = Phase.NIGHT; this.#effects = []; this.#votes.clear(); this.#voteId = null;
        this.#firstBallotVotes = null;
        this.#voteResult = null;
        this.#completedNightActions = [];
        this.#visitResults.clear();
        let joinedMafia = false;
        for (const player of this.players) {
            if (player.joinMafiaForNight()) joinedMafia = true;
        }
        if (joinedMafia) {
            this.#checkWinner();
            if (this.phase === Phase.FINISHED) return;
        }
        this.#queue = this.players.filter(player => player.alive)
            .flatMap(player => player.role.nightActions
                .filter(action => !action.evenNightsOnly || this.round % 2 === 0)
                .map(({ action, order }) => ({ playerId: player.playerId, action, order })))
            .sort((a, b) => a.order - b.order);
        this.#next();
    }
    #next() {
        const next = this.#queue.shift();
        this.#current = next ? Object.freeze({
            playerId: next.playerId, action: next.action, promptId: randomUUID()
        }) : null;
    }
    startNextNightAction() {
        requireThat(this.canStartNextNightAction, 'PHASE_NOT_READY');
        this.#next();
        this.revision++;
    }
    promptFor(id) {
        const p = this.#current;
        if (this.phase !== Phase.NIGHT || !p || p.playerId !== id) return null;
        const actor = this.getPlayer(id);
        return { promptId: p.promptId, action: p.action, targets: this.players.filter(t => targetAllowed(p.action, actor,t)).map(t => t.playerId) };
    }
    submitNight(id, promptId, targetId) {
        requireThat(this.phase === Phase.NIGHT && this.#current, 'NO_NIGHT_ACTION');
        requireThat(this.#current.playerId === id, 'NOT_YOUR_TURN');
        requireThat(this.#current.promptId === promptId, 'STALE_PROMPT');
        const actor = this.getPlayer(id), target = targetId === null ? null : this.getPlayer(targetId);
        requireThat(targetId === null || target, 'INVALID_TARGET');
        const { action } = this.#current;
        const effect = executeAction(action, actor, target);
        if (actor.role.hasFlag(RoleFlag.NO_CONSECUTIVE_TARGET)) {
            actor.lastNightTargets.set(action, targetId);
        }
        if (effect.kind === 'result') actor.results.push({ round: this.round, action, ...effect });
        else this.#effects.push(effect);
        this.#completedNightActions.push({ playerId: id, action, targetId });
        this.#current = null;
        this.revision++;
    }
    submitVote(id, voteId, targetId) {
        requireThat(this.phase === Phase.VOTING && voteId === this.#voteId, 'STALE_VOTE');
        requireThat(this.getPlayer(id)?.alive, 'NOT_ALIVE');
        requireThat(!this.#votes.has(id), 'ALREADY_VOTED');
        requireThat(this.#voteDeadline !== null && Date.now() < this.#voteDeadline, 'STALE_VOTE');
        requireThat(targetId === null || this.#voteTargets().includes(targetId), 'INVALID_TARGET');
        this.#votes.set(id, targetId);
        if (this.#votes.size === this.players.filter(player => player.alive).length) this.#closeVote();
        this.revision++;
    }
    voteFor(id) {
        if (this.phase !== Phase.VOTING || this.#voteDeadline === null ||
            !this.getPlayer(id)?.alive || this.hasVoted(id)) return null;
        return { voteId: this.#voteId, targets: this.#voteTargets() };
    }
    #voteTargets() {
        if (this.#voteCandidates.length) return [KEEP_BOTH, ELIMINATE_BOTH];
        return this.players.filter(player => player.alive).map(player => player.playerId);
    }
    #openVote(candidates = []) {
        this.phase = Phase.VOTING;
        this.#votes.clear();
        this.#voteId = randomUUID();
        this.#voteCandidates = candidates;
        this.#voteDeadline = Date.now() + VOTE_DURATION_MS;
    }
    #closeVote() {
        this.#voteDeadline = null;
        if (!this.#tieBreakVote || this.#voteCandidates.length) return;
        const leaders = pluralityLeaders(this.#votes.values());
        if (leaders.length === 2) {
            this.#firstBallotVotes = this.dayVotes;
            this.#openVote(leaders);
        }
    }
    expireVote() {
        if (this.#voteDeadline === null || Date.now() < this.#voteDeadline) return false;
        for (const player of this.players) {
            if (player.alive && !this.hasVoted(player.playerId)) this.#votes.set(player.playerId, null);
        }
        this.#closeVote();
        this.revision++;
        return true;
    }
    #eliminate(ids) {
        this.lastEliminated = [...ids];
        for (const id of ids) this.getPlayer(id).alive = false;
        if (ids.length) this.#checkWinner();
    }

    #checkWinner() {
        const alive = this.players.filter(player => player.alive);
        const mafia = alive.filter(player => player.role.team === Team.MAFIA).length;
        if (mafia === 0) {
            this.finish(Team.CIVILIAN);
            return;
        }
        if (alive.some(player => player.role.hasFlag(RoleFlag.MANIAC))) return;
        const civilians = alive.filter(player => player.role.team === Team.CIVILIAN).length;
        if (civilians <= mafia) this.finish(Team.MAFIA);
    }
    #resolveNight() {
        const immune = new Set(this.players.filter(player => player.role.hasFlag(RoleFlag.IMMORTAL)).map(player => player.playerId));
        const victims = new Set(resolveNight(this.#effects, immune));
        for (const effect of this.#effects) {
            if (victims.has(effect.playerId)) continue;
            if (effect.kind === 'visit') {
                const visitors = new Set(this.#completedNightActions
                    .filter(action => action.targetId === effect.targetId && action.playerId !== effect.playerId)
                    .map(action => action.playerId));
                this.#visitResults.set(effect.playerId, { targetId: effect.targetId, visitors: [...visitors] });
            }
            if (effect.kind === 'swapRoles' && !victims.has(effect.targetId)) {
                this.getPlayer(effect.playerId).swapRoleWith(this.getPlayer(effect.targetId));
            }
        }
        this.#eliminate([...victims]);
    }
    advance() {
        requireThat(this.ready, 'PHASE_NOT_READY');
        switch (this.phase) {
            case Phase.NIGHT:
                this.#resolveNight();
                if (this.phase === Phase.FINISHED) return;
                this.phase = Phase.NIGHT_RESULTS;
                break;
            case Phase.NIGHT_RESULTS:
                this.#startDay();
                break;
            case Phase.DAY:
                this.#discussion = null;
                this.#speakers = [];
                this.#openVote();
                break;
            case Phase.VOTING: {
                this.#voteResult = {
                    dayVotes: this.#firstBallotVotes ?? this.dayVotes,
                    runoff: this.#firstBallotVotes && { candidates: this.voteCandidates, votes: this.dayVotes }
                };
                const leaders = pluralityLeaders(this.#votes.values());
                const victims = this.#voteCandidates.length
                    ? (leaders.length === 1 && leaders[0] === ELIMINATE_BOTH ? this.#voteCandidates : [])
                    : (leaders.length === 1 ? leaders : []);
                const hasAlibi = this.#effects.some(effect => effect.kind === 'alibi' && victims.includes(effect.targetId));
                this.#eliminate(hasAlibi ? [] : victims);
                if (this.phase === Phase.FINISHED) return;
                this.phase = Phase.VOTE_RESULTS;
                break;
            }
            case Phase.VOTE_RESULTS:
                this.#startNight();
                if (this.phase === Phase.FINISHED) return;
                break;
        }
        this.revision++;
    }
    finish(winner = null) {
        this.phase = Phase.FINISHED;
        this.winner = winner;
        this.#queue = [];
        this.#current = null;
        this.#voteId = null;
        this.#voteDeadline = null;
        this.#discussion = null;
        this.#speakers = [];
        this.#effects = [];
        this.#votes.clear();
        this.revision++;
    }
}
