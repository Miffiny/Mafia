import {el,button,panel,text,nameOf} from '../dom.js';
import {roles,roleName,actions,actionName} from '../roles.js';
import {isResultPhase,phaseHeader,runoffChoices} from '../components/phase-header.js';
import {playerList} from '../components/player-list.js';
import {actionFor} from '../store.js';
export function playerView(state,ctx){
    const {self,game}=state, me=state.players.find(p=>p.id===self.playerId), action=actionFor(state), busy=ctx.busy||!ctx.ready;
    if (isResultPhase(game.phase)) return [phaseHeader(state), game.phase === 'vote-results' ? playerList(state) : null];
    const role=roles[self.roleId], chosen=ctx.selected;
    const runoff = game.ballot?.candidates.length > 0;
    const joinsMafia = self.roleId === 'twoFaced' && self.results.some(result => result.action === 'investigate' && result.isMafia);
    const rolePanel=el('section',{class:`panel role-panel role-${self.roleId}`},el('div',{class:'eyebrow'},'Ваша роль'),el('div',{class:'role-name'},roleName(self.roleId)),text(role?.description??''),
        joinsMafia ? text('Ви знайшли мафію. Наступної ночі ви приєднаєтеся до неї.') : null);
    const visit = self.visit;
    const visitPanel = visit ? panel(el('h2', {}, 'Нічні відвідувачі'),
        text(`Кого відвідали: ${visit.targetName}`),
        visit.visitors.length ? el('ul', {}, visit.visitors.map(name => el('li', {}, name))) : text('Інших відвідувачів не було.')) : null;
    const mafiaKill = self.mafiaVotes !== undefined && action?.type === 'night.submit' && action.action === 'kill';
    const submit = targetId => ctx.send(action.type, { ...action.payload, targetId });
    const selectionLabel = targetId => `Ви обрали «${nameOf(state, targetId)}»`;
    let actionPanel;
    if(action&&me?.alive){
        const daytime = action.type === 'vote.submit';
        const voting = daytime || mafiaKill;
        const label = runoff
            ? (chosen ? `Підтвердити: ${runoffChoices[chosen]}` : 'Підтвердити голос')
            : voting
            ? (chosen ? `Підтвердити голос за «${nameOf(state, chosen)}»` : 'Підтвердити голос')
            : (chosen ? selectionLabel(chosen) : actionName(action.action));
        actionPanel = el('section', { class: 'panel action-panel' },
            el('h2', {}, voting ? 'Ваш голос' : 'Ваш хід'),
            text(runoff ? 'Оберіть рішення щодо обох гравців.' : voting ? 'Оберіть гравця та підтвердьте голос.' : actions[action.action]?.help ?? 'Оберіть ціль.'),
            runoff && action.targets.map(choice => button(runoffChoices[choice], () => ctx.select(choice), {
                class: 'secondary', disabled: busy, attrs: { 'aria-pressed': String(chosen === choice) }
            })),
            button(label, () => submit(chosen), { disabled: busy || !action.targets.includes(chosen) }),
            button(daytime ? 'Утриматися' : 'Пропустити хід', () => {
                if (confirm(daytime ? 'Підтвердити утримання?' : 'Пропустити нічний хід?')) submit(null);
            }, { class: 'secondary', disabled: busy }));
    }else if(game.phase!=='day'){
        let title,detail;
        if(!me?.alive){title='Ви вибули';detail='Можете спостерігати за грою, але не виконувати дії.';}
        else if(game.phase==='voting'){title=self.voteSubmitted?'Вашу участь зараховано':'Очікування голосування';detail='Очікуйте завершення фази.';}
        else if(self.lastNightAction){
            title=self.lastNightAction.targetId === null ? 'Ви пропустили хід' : selectionLabel(self.lastNightAction.targetId);
            detail=self.nightSubmitted ? 'Очікуйте завершення ночі.' : 'Очікуйте свого наступного ходу.';
        }
        else if(self.roleId==='civilian'||self.roleId==='immortal'){title='Очікування завершення ночі';detail='У вашої ролі немає нічної дії.';}
        else if(self.roleId==='thief'&&game.round%2!==0){title='Очікування завершення ночі';detail='Крадій діє лише парними ночами.';}
        else{title='Очікування вашого ходу';detail='Ведучий повідомить, коли можна діяти.';}
        actionPanel=panel(el('h2',{},title),text(detail));
    }
    return [phaseHeader(state),!state.hostConnected?el('div',{class:'banner'},'Ведучий не підключений.'):null,rolePanel,actionPanel,visitPanel,playerList(state,{action:me?.alive&&!runoff?action:null,selected:chosen,select:ctx.select,busy}),self.results.length?panel(el('h2',{},'Історія ваших перевірок'),[...self.results].reverse().map(r=>el('div',{class:`result-line ${(r.action==='investigate'?r.isMafia:r.isDetective)?'positive-text':'negative-text'}`},`Ніч ${r.round} · ${nameOf(state,r.targetId)} — `,r.action==='investigate'?(r.isMafia?'Мафія':'Не мафія'):(r.isDetective?'Детектив':'Не детектив')))):null];
}
