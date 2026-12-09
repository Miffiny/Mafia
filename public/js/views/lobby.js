import {el,button,panel,text} from '../dom.js';
import {specialRoles,roleName} from '../roles.js';
import {configStatus} from '../store.js';
import {playerList} from '../components/player-list.js';
import {phaseHeader} from '../components/phase-header.js';
export function lobbyView(state,ctx){
    const host=state.self.kind==='host';
    const list=playerList(state,{busy:!ctx.ready||ctx.busy,remove:host?id=>ctx.send('room.remove',{playerId:id}):null});
    const url=new URL(`/room/${encodeURIComponent(state.roomId)}`,location.origin).href;
    const invite=panel(el('h2',{},'Посилання на кімнату'),el('div',{class:'invite'},url),button('Копіювати посилання',()=>ctx.copy(url),{class:'secondary'}));
    if(!host)return [phaseHeader(state),!state.hostConnected?el('div',{class:'banner'},'Ведучий не підключений.'):null,list,panel(el('h2',{},'Очікування початку'),text('Ведучий налаштує ролі та запустить гру.'))];
    const settings=ctx.settings, status=configStatus(settings,state.players);
    const dirty=specialRoles.some(id=>(settings[id]??0)!==(state.settings[id]??0)) ||
        settings.tieBreakVote !== (state.settings.tieBreakVote === true);
    const counters=specialRoles.map(id=>el('div',{class:'counter'},el('span',{class:`role-label role-${id}`},roleName(id)),el('div',{class:'row count-controls'},button('−',()=>ctx.changeSetting(id,(settings[id]??0)-1),{class:'secondary compact',disabled:!ctx.ready||ctx.busy||(settings[id]??0)===0,attrs:{'aria-label':`Зменшити: ${roleName(id)}`}}),el('output',{'aria-label':roleName(id)},settings[id]??0),button('+',()=>ctx.changeSetting(id,(settings[id]??0)+1),{class:'secondary compact',disabled:!ctx.ready||ctx.busy||(settings[id]??0)>=32,attrs:{'aria-label':`Збільшити: ${roleName(id)}`}}))));
    const tieBreakVote = el('label', { class: 'row' },
        el('input', { type: 'checkbox', checked: settings.tieBreakVote, disabled: !ctx.ready || ctx.busy,
            onChange: event => ctx.changeSetting('tieBreakVote', event.target.checked) }),
        'Другий тур, якщо двоє лідерів набрали порівну голосів');
    return [phaseHeader(state),invite,el('div',{class:'columns'},list,panel(el('h2',{},'Налаштування гри'),counters,el('div',{class:'row spread'},'Мирні',el('strong',{},Math.max(0,status.civilians))),tieBreakVote,text(status.reason||'Конфігурація допустима.',status.reason?'error-text':'muted'),dirty?text('Є незбережені зміни.'):null,button('Зберегти налаштування',()=>ctx.saveSettings(),{class:'secondary',disabled:!ctx.ready||ctx.busy||!dirty||specialRoles.some(id=>!Number.isInteger(settings[id])||settings[id]<0||settings[id]>32)}),button('Почати гру',()=>ctx.startGame(),{disabled:!ctx.ready||ctx.busy||!!status.reason})))];
}
