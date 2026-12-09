import {createConnection} from './connection.js';
import {routeRoom,loadSession,saveSession,forgetSession,roomPath} from './session.js';
import {createStore} from './store.js';
import {specialRoles} from './roles.js';
import {entryView} from './views/entry.js';
import {lobbyView} from './views/lobby.js';
import {hostView} from './views/host.js';
import {playerView} from './views/player.js';
import {createChatView} from './components/chat.js';
import {el} from './dom.js';
const root=document.querySelector('#app'), connectionLabel=document.querySelector('#connection'), notice=document.querySelector('#notice');
const renderChat = createChatView(document.querySelector('#chat'));
const store=createStore();
let roomId=routeRoom(), credentials=loadSession(roomId), pendingState=null, busy=false, ready=false, draftName='', settings=null, noticeTimer, epoch=0;
let dismissedGameId = null;
let phaseEndsAt = null, phaseClock;
const errors={OFFLINE:'Немає з’єднання.',ACK_TIMEOUT:'Сервер не підтвердив команду. Перепідключення для синхронізації.',INVALID_SESSION:'Сесія більше не дійсна.',UNAUTHENTICATED:'Сесію втрачено.',ROOM_NOT_FOUND:'Кімната не існує або сервер було перезапущено.',NOT_IN_LOBBY:'Гра вже почалася.',NAME_TAKEN:'Це ім’я вже зайняте.',ROOM_FULL:'Кімната заповнена.',PLAYER_DISCONNECTED:'Не всі гравці підключені.',INVALID_PLAYER_COUNT:'Некоректна кількість гравців або ролей.',MAFIA_REQUIRED:'Потрібна мафіозна роль.',CIVILIAN_REQUIRED:'Потрібна мирна роль.',PHASE_NOT_READY:'Фазу ще не можна завершити.',STALE_REVISION:'Стан гри змінився. Спробуйте ще раз.',STALE_PROMPT:'Цей хід вже не актуальний.',STALE_VOTE:'Це голосування вже завершено.',NOT_YOUR_TURN:'Зараз не ваш хід.',INVALID_TARGET:'Недопустима ціль.',ALREADY_VOTED:'Ви вже проголосували.',RATE_LIMIT:'Забагато команд. Спробуйте пізніше.',CHAT_UNAVAILABLE:'Цей чат уже недоступний.',STALE_GAME:'Ця партія вже завершилася.',INTERNAL_ERROR:'Внутрішня помилка сервера.'};
function message(value,isError=false){clearTimeout(noticeTimer);notice.textContent=value;notice.classList.toggle('error',isError);notice.hidden=false;noticeTimer=setTimeout(()=>notice.hidden=true,6500);}
function accept(state){
    if(!state||!credentials||state.roomId!==credentials.roomId||state.self.kind!==credentials.kind||(credentials.kind==='player'&&state.self.playerId!==credentials.participantId))return;
    const previous=store.state;
    store.setState(state);
    const deadline = state.game?.discussion?.deadline ?? state.game?.ballot?.deadline;
    phaseEndsAt = deadline == null ? null : performance.now() + Math.max(0, deadline - (state.serverTime ?? Date.now()));
    if (state.game?.id !== dismissedGameId) dismissedGameId = null;
    if(!previous||previous.game&&!state.game||!settings) settings={
        ...Object.fromEntries(specialRoles.map(id=>[id,state.settings[id]??0])),
        tieBreakVote: state.settings.tieBreakVote === true
    };
    render();
}
function clearSession(){forgetSession(roomId);credentials=null;pendingState=null;store.clear();settings=null;dismissedGameId=null;}
function remember(data){credentials=data;roomId=data.roomId;if(!saveSession(data))message('Браузер не зберігає сесію; перезавантаження може її втратити.',true);history.replaceState(null,'',roomPath(roomId));if(pendingState)accept(pendingState);pendingState=null;}
function revoked(){epoch++;busy=false;clearSession();ready=false;message('Сесія завершена або вас видалено з кімнати.',true);connection.reconnect();render();}
const connection=createConnection({
    async connect(){
        const turn=++epoch;ready=false;busy=false;pendingState=null;render();
        if(credentials){
            const result=await connection.send('session.resume',{token:credentials.token});
            if(turn!==epoch)return;
            if(result.ok)remember(result.data);
            else if(result.error==='ACK_TIMEOUT'){message(errors.ACK_TIMEOUT,true);connection.reconnect();return;}
            else{clearSession();message(errors[result.error]??result.error,true);}
        }
        ready=true;render();
    },
    disconnect(){epoch++;ready=false;busy=false;pendingState=null;render();},
    error(){ready=false;render();},
    state(state){if(state===null){revoked();return;}if(!ready||!credentials)pendingState=state;else accept(state);}
});
async function send(type,payload={}){
    if(!ready||busy)return false;
    const turn=epoch;busy=true;render();
    const result=await connection.send(type,payload);
    if(turn!==epoch)return false;
    busy=false;
    if(result.ok){if(result.data?.token)remember(result.data);render();return true;}
    message(errors[result.error]??`Помилка: ${result.error}`,true);
    if(result.error==='ACK_TIMEOUT'){ready=false;connection.reconnect();}
    else if(result.error==='UNAUTHENTICATED'||result.error==='INVALID_SESSION'){revoked();}
    render();return false;
}
async function copy(value){try{await navigator.clipboard.writeText(value);message('Посилання скопійовано.');}catch{message('Скопіюйте адресу з поля посилання вручну.',true);}}
function render(){
    connectionLabel.textContent=ready?'Підключено':connection.connected?'Синхронізація…':'Немає з’єднання · повторна спроба';connectionLabel.className=`connection ${ready?'online':'offline'}`;
    const ctx={ready,busy,draftName,setName:v=>draftName=v,send,copy,settings,selected:store.selected,select:id=>{store.select(id);render();},changeSetting:(id,n)=>{settings={...settings,[id]:n};render();},saveSettings:()=>send('room.settings',{settings:{...settings}}),startGame:async()=>{if(await send('room.settings',{settings:{...settings}}))await send('game.start');}};
    const state=store.state;
    document.body.dataset.phase = state?.game?.phase ?? 'lobby';
    ctx.returnToLobby = gameId => {
        dismissedGameId = gameId;
        render();
    };
    let view;
    if(!state&&credentials)view=el('section',{class:'panel narrow'},el('h2',{},'Відновлення сесії…'),el('p',{class:'muted'},'Очікування стану кімнати.'));
    else if(!state)view=entryView(roomId,ctx);
    else if(!state.game)view=lobbyView(state,ctx);
    else if(state.self.kind==='player' && state.game.phase==='finished' && state.game.id===dismissedGameId){
        view=lobbyView({...state,game:null,host:undefined,players:state.players.map(player=>({...player,alive:true}))},ctx);
    }
    else view=state.host?hostView(state,ctx):playerView(state,ctx);
    root.replaceChildren(...[view].flat().filter(Boolean));root.setAttribute('aria-busy',String(busy||!ready));
    renderChat(state, ctx);
    clearInterval(phaseClock);
    const countdown = root.querySelector('[data-phase-clock]');
    if (countdown && phaseEndsAt !== null) {
        const tick = () => {
            const seconds = Math.max(0, Math.ceil((phaseEndsAt - performance.now()) / 1000));
            const remaining = seconds < 60 ? `${seconds} с` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
            countdown.textContent = `Залишилося: ${remaining}`;
            if (seconds === 0) clearInterval(phaseClock);
        };
        phaseClock = setInterval(tick, 200);
        tick();
    }
}
render();connection.start();
