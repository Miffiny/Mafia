import {el,button,text} from '../dom.js';
export function entryView(roomId,ctx){
    const input=el('input',{id:'entry-name',name:'name',maxlength:roomId?32:64,required:true,autocomplete:'off',value:ctx.draftName,placeholder:roomId?'Ваше ім’я':'Наприклад, Friday Mafia',onInput:e=>ctx.setName(e.target.value)});
    const submit=el('button',{type:'submit',class:'button wide',disabled:!ctx.ready||ctx.busy},roomId?'Приєднатися':'Створити кімнату');
    const form=el('form',{class:'panel narrow',onSubmit:e=>{e.preventDefault();const name=input.value.trim();if(name)ctx.send(roomId?'room.join':'room.create',roomId?{roomId,name}:{name});}},el('div',{class:'eyebrow'},'MAFIA / ',roomId?'JOIN':'HOST'),el('h1',{},roomId?'Приєднання до гри':'Створіть кімнату'),text(roomId?'Введіть ім’я, яке побачать інші учасники.':'Ви станете ведучим. Гравці приєднаються за посиланням.'),el('label',{class:'form-label',for:'entry-name'},roomId?'Ваше ім’я':'Назва кімнати',input),submit,roomId?el('a',{href:'/',class:'bottom-link'},'На головну'):null);
    return form;
}
