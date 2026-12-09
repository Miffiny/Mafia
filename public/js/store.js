export function actionFor(state) {
    if (!state?.game || state.self.kind!=='player') return null;
    const {self,game}=state;
    if (game.phase==='night' && self.prompt) return { type:'night.submit', key:self.prompt.promptId, action:self.prompt.action, targets:self.prompt.targets, payload:{gameId:game.id,promptId:self.prompt.promptId} };
    if (game.phase==='voting' && self.vote) return { type:'vote.submit', key:self.vote.voteId, action:'vote', targets:self.vote.targets, payload:{gameId:game.id,voteId:self.vote.voteId} };
    return null;
}
export function createStore() {
    let state=null, selected=null, actionKey=null;
    return {
        get state(){return state;}, get selected(){return selected;},
        setState(next){state=next;const action=actionFor(next);if(action?.key!==actionKey || !action?.targets.includes(selected)) selected=null;actionKey=action?.key??null;},
        select(id){const a=actionFor(state);if(a?.targets.includes(id)) selected=id;},
        clear(){state=null;selected=null;actionKey=null;}
    };
}
export function latestChecks(results=[]) {
    const map=new Map();
    for(const result of results) if(result.action==='investigate'||result.action==='checkDetective') map.set(result.targetId,result);
    return map;
}
export function configStatus(settings,players) {
    const counts=Object.entries(settings).filter(([id])=>id!=='tieBreakVote').map(([,value])=>value);
    const count=counts.reduce((a,b)=>a+b,0);
    const civilians=players.length-count;
    const mafia=(settings.mafia??0)+(settings.don??0);
    const valid=counts.every(n=>Number.isInteger(n)&&n>=0&&n<=32);
    let reason='';
    if(!valid) reason='Некоректна кількість ролей.';
    else if(players.length<2) reason='Потрібно щонайменше два гравці.';
    else if(civilians<0) reason='Спеціальних ролей більше, ніж гравців.';
    else if(mafia===0) reason='Потрібна хоча б одна роль мафії або дона.';
    else if(civilians===0&&count===mafia+(settings.maniac??0)) reason='Потрібен хоча б один мирний.';
    else if(players.some(p=>!p.connected)) reason='Не всі гравці підключені.';
    return {civilians,reason};
}
