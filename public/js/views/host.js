import {el,button,panel,text,nameOf} from '../dom.js';
import {roleName} from '../roles.js';
import {isResultPhase,phaseHeader} from '../components/phase-header.js';
import {playerList} from '../components/player-list.js';
export function hostView(state,ctx){
    const {game,host}=state, busy=ctx.busy||!ctx.ready, alive=state.players.filter(p=>p.alive).length;
    const canModerate = state.self.kind === 'host';
    const revision = { gameId: game.id, revision: host.revision };
    const advancePhase = label => button(label, () => ctx.send('game.advance', revision), { disabled: busy || !host.canAdvance });
    if (isResultPhase(game.phase)) {
        return [phaseHeader(state), game.phase === 'vote-results' ? playerList(state) : null,
            canModerate ? advancePhase(game.phase === 'night-results' ? 'Почати день' : 'Почати ніч') : null];
    }
    let progress, hasPendingNightActions = false;
    if(game.phase==='night'){
        const queue=host.nightProgress??[], done=queue.filter(q=>q.status==='done').length;
        const assignedRoles = new Map(host.roles.map(role => [role.playerId, role.roleId]));
        hasPendingNightActions = queue.some(q => q.status === 'pending');
        const status = host.canStartNextNightAction ? 'Можна почати наступну дію.'
            : host.canAdvance ? 'Усі нічні дії виконано.' : 'Очікування відповіді поточного гравця.';
        const queueItems = queue.map(item => {
            const roleId = assignedRoles.get(item.playerId);
            const offline = item.status === 'current' && !state.players.find(p => p.id === item.playerId)?.connected;
            return el('div', { class: `queue-item ${item.status}` },
                el('span', { class: 'queue-mark' }, item.status === 'done' ? '✓' : item.status === 'current' ? '›' : '○'),
                el('span', {}, el('span', { class: `role-label role-${roleId}` }, roleName(roleId)), ' · ', nameOf(state, item.playerId)),
                offline ? el('small', { class: 'error-text' }, 'Не підключений') : null);
        });
        progress = [el('h2', {}, 'Нічні ролі'), text(`${done} / ${queue.length} виконано`),
            el('progress', { value: done, max: queue.length || 1, 'aria-label': 'Прогрес ночі' }), queueItems, text(status)];
    }else if(game.phase==='voting')progress=[el('h2',{},'Участь у голосуванні'),el('h1',{},`${host.votedCount??0} / ${alive}`),el('progress',{value:host.votedCount??0,max:alive||1,'aria-label':'Прогрес голосування'})];
    else if(game.phase==='finished')progress=[el('h2',{},'Партія завершена'),text(canModerate ? 'Поверніться до лобі, щоб зіграти ще раз.' : 'Наступну партію запустить ведучий.')];
    const next={night:'Показати результати ночі',day:'Почати голосування',voting:'Показати результати голосування'};
    const finished = game.phase === 'finished';
    if (!canModerate) {
        const lobby = finished ? button('Повернутися до лобі', () => ctx.returnToLobby(game.id)) : null;
        const offline = !state.hostConnected ? el('div', { class: 'banner' }, 'Ведучий не підключений.') : null;
        const list = playerList(state);
        return [phaseHeader(state), offline, progress ? el('div', { class: 'columns' }, list, panel(progress, lobby)) : list];
    }
    const advance = finished
        ? button('Повернутися до лобі', () => ctx.send('game.reset'), { disabled: busy })
        : hasPendingNightActions
            ? button('Наступна дія', () => ctx.send('night.next', revision), { disabled: busy || !host.canStartNextNightAction })
            : advancePhase(next[game.phase]);
    const finish = finished ? null : button('Завершити партію', () => {
        if (confirm('Завершити поточну партію?')) ctx.send('game.finish', { gameId: game.id });
    }, { class: 'danger', disabled: busy });
    return [phaseHeader(state), el('div', { class: 'columns' }, playerList(state), panel(progress, advance, finish))];
}
