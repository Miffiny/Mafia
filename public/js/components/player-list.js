import {el,panel,button,nameOf} from '../dom.js';
import {actionName,roleName} from '../roles.js';
import {latestChecks} from '../store.js';
import {voteIcons} from './vote-icons.js';
export function playerList(state,{action=null,selected=null,select=()=>{},busy=false,remove=null}={}){
    const assigned=new Map((state.host?.roles??[]).map(r=>[r.playerId,r.roleId]));
    const personal = state.host ? {} : state.self;
    const checks=latestChecks(personal.results), teammates=new Set(personal.teammates??[]);
    const visibleVotes = state.game?.dayVotes ?? [];
    const nightProgress = state.game?.phase === 'night' ? state.host?.nightProgress ?? [] : [];
    const cards=state.players.map(p=>{
        const check=checks.get(p.id), positive=check?.action==='investigate'?check.isMafia:check?.isDetective;
        const available=!!action?.targets.includes(p.id)&&!busy, own=p.id===state.self.playerId;
        const speaking = p.id === state.game?.discussion?.speakerId;
        const cls=['player',!p.alive?'dead':'',teammates.has(p.id)?'teammate':'',check?(positive?'positive':'negative'):'',available?'selectable':'',selected===p.id?'selected':'',speaking?'speaking':''].join(' ');
        const label=el('span',{class:'player-name'},p.name,own?' (ви)':'');
        const votes = visibleVotes.filter(vote => vote.targetId === p.id);
        const info=[label,el('span',{class:'player-meta'},el('span',{class:`dot ${p.connected?'':'offline'}`}),p.connected?'Підключений':'Не підключений',p.alive?'':' · Вибув'),assigned.has(p.id)?el('span',{class:`role-label role-${assigned.get(p.id)}`},roleName(assigned.get(p.id))):null,teammates.has(p.id)?el('span',{class:'result-line positive-text'},'Член мафії'):null,check?el('span',{class:`result-line ${positive?'positive-text':'negative-text'}`},check.action==='investigate'?(positive?'Мафія':'Не мафія'):(positive?'Детектив':'Не детектив'),` · ніч ${check.round}`):null];
        if (speaking) info.push(el('span', { class: 'speaker-label' }, 'Має слово'));
        info.push(voteIcons(state, votes));
        const stripes = nightProgress.filter(entry => entry.status === 'done' && entry.targetId === p.id)
            .map(({ playerId, action }) => {
                const roleId = assigned.get(playerId);
                const description = `${nameOf(state, playerId)} (${roleName(roleId)}) · ${actionName(action)}`;
                return el('span', { class: `night-target-stripe role-${roleId}`, role: 'img',
                    title: description, 'aria-label': description });
            });
        const cardClass = stripes.length ? `${cls} has-night-targets` : cls;
        const content = stripes.length ? [
            el('div', { class: 'night-target-stripes', role: 'group', 'aria-label': 'Нічні дії' }, stripes),
            el('div', { class: 'player-content' }, info)
        ] : info;
        const card=action&&action.targets.includes(p.id)?el('button',{type:'button',class:cardClass,disabled:busy,'aria-pressed':String(selected===p.id),onClick:()=>select(p.id)},content):el('div',{class:cardClass},content);
        return remove?el('div',{class:'stack'},card,button('Видалити',()=>remove(p.id),{class:'secondary compact',disabled:busy})):card;
    });
    return panel(el('div',{class:'section-title'},el('h2',{},`Учасники (${state.players.length})`),action?el('small',{},'Оберіть ціль'):null),cards.length?el('div',{class:'players'},cards):el('p',{class:'muted'},'Поки що немає гравців.'));
}
