import {el,nameOf} from '../dom.js';

export function voteIcons(state, votes) {
    if (!votes.length) return null;
    const names = votes.map(vote => nameOf(state, vote.playerId));
    const description = `Голоси (${names.length}) — ${names.join(', ')}`;
    return el('span', { class: 'vote-icons', role: 'img', 'aria-label': description, title: description },
        names.map(name => el('span', { class: 'vote-icon', title: name, 'aria-hidden': 'true' })));
}
