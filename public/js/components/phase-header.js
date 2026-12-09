import {el,nameOf} from '../dom.js';
import {voteIcons} from './vote-icons.js';
const phases = {
    lobby: ['Лобі', 'Підготовка до партії'],
    night: ['Ніч', 'Нічні дії виконуються послідовно'],
    'night-results': ['Результати ночі'],
    day: ['День'],
    voting: ['Голосування', 'Гравці обирають, хто вибуде'],
    'vote-results': ['Результати голосування'],
    finished: ['Гру завершено']
};
const winnerTitles = { mafia: 'Перемогла мафія', civilian: 'Перемогли мирні' };
export const isResultPhase = phase => phase === 'night-results' || phase === 'vote-results';
export const runoffChoices = {
    'keep-both': 'Залишити обох живими',
    'eliminate-both': 'Вигнати обох'
};

export function phaseHeader(state){
    const { game } = state;
    const phase = game?.phase ?? 'lobby';
    const [title, subtitle] = phases[phase];
    const results = isResultPhase(phase);
    const finished = phase === 'finished';
    const viewer = state.self.kind === 'host' ? 'Ведучий' : state.host && !finished ? 'Спостерігач' : 'Гравець';
    const ballot = game?.ballot;
    const discussion = game?.discussion;
    const runoff = ballot?.candidates.length > 0;
    const runoffResult = game?.runoffResult;
    const headline = finished ? winnerTitles[game.winner] ?? title : runoff ? 'Другий тур голосування' : title;
    const eliminated = results || (finished && game.winner) ? game.lastEliminated : [];
    return el('section', { class: `phase ${phase}` },
        el('div', { class: 'eyebrow' }, state.name, ' · ', viewer),
        el('h1', {}, headline, game && !finished && !results ? ` ${game.round}` : ''),
        runoff ? el('p', {}, ballot.candidates.map(id => nameOf(state, id)).join(' та ')) : subtitle && el('p', {}, subtitle),
        discussion && (discussion.speakerId !== null
            ? el('p', {}, 'Слово має ', el('strong', {}, nameOf(state, discussion.speakerId)))
            : el('p', {}, discussion.deadline === null ? 'Час обговорення сплив. Очікуйте на голосування.' : 'Загальне обговорення')),
        ballot && (ballot.deadline === null
            ? el('p', {}, 'Голосування закрито. Очікуйте на результати.') : null),
        (discussion?.deadline != null || ballot?.deadline != null) && el('p', { role: 'timer', 'data-phase-clock': '' }),
        runoffResult && el('div', {},
            el('p', {}, 'Другий тур · ', runoffResult.candidates.map(id => nameOf(state, id)).join(' та ')),
            el('ul', {}, Object.entries(runoffChoices).map(([choice, label]) => {
                const votes = runoffResult.votes.filter(vote => vote.targetId === choice);
                return el('li', {}, `${label} (${votes.length})`, voteIcons(state, votes));
            }))),
        eliminated.map(id => el('p', {}, `Гравець ${nameOf(state, id)} вибув`)),
        results && eliminated.length === 0 && el('p', {}, 'Ніхто не вибув'),
        el('small', {}, `${state.players.filter(p => p.alive).length} / ${state.players.length} живих гравців`));
}
