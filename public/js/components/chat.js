import {el,nameOf,text} from '../dom.js';

const titles = { day: 'Загальний чат', mafia: 'Чат мафії' };

export function createChatView(root) {
    const heading = el('h2', { id: 'chat-heading' });
    const log = el('ol', { class: 'chat-log', role: 'log', 'aria-labelledby': 'chat-heading', tabindex: '0' });
    const empty = text('Повідомлень ще немає.');
    const readOnly = text('Чат доступний для читання.');
    const input = el('input', {
        'aria-label': 'Повідомлення', placeholder: 'Напишіть повідомлення', maxlength: 400,
        autocomplete: 'off', required: true, onInput: updateButton
    });
    const submit = el('button', { type: 'submit', class: 'button', disabled: true }, 'Надіслати');
    const form = el('form', { class: 'chat-form', onSubmit: sendMessage }, input, submit);
    root.replaceChildren(heading, log, empty, readOnly, form);

    let active = null;
    let lastId = 0;

    function updateButton() {
        submit.disabled = !active?.canSend || !active.ctx.ready || active.ctx.busy || !input.value.trim();
    }

    async function sendMessage(event) {
        event.preventDefault();
        if (submit.disabled) return;
        const { key, gameId, round, channel, ctx } = active;
        const draft = input.value;
        const sent = await ctx.send('chat.send', { gameId, round, channel, text: draft.trim() });
        if (sent && active?.key === key && input.value === draft) input.value = '';
        updateButton();
    }

    return (state, ctx) => {
        const chat = state?.chat;
        const key = chat ? `${state.game.id}:${state.game.round}:${chat.channel}` : null;
        if (key !== (active?.key ?? null)) {
            log.replaceChildren();
            input.value = '';
            lastId = 0;
        }
        active = chat ? { key, gameId: state.game.id, round: state.game.round, channel: chat.channel, canSend: chat.canSend, ctx } : null;
        root.hidden = !chat;
        if (!chat) return;

        heading.textContent = titles[chat.channel];
        log.hidden = chat.messages.length === 0;
        empty.hidden = !log.hidden;
        const atEnd = log.scrollHeight - log.clientHeight - log.scrollTop < 24;
        const firstId = chat.messages[0]?.id;
        while (log.firstElementChild && Number(log.firstElementChild.dataset.messageId) < firstId) {
            log.firstElementChild.remove();
        }
        for (const message of chat.messages) {
            if (message.id <= lastId) continue;
            log.append(el('li', { 'data-message-id': message.id },
                el('strong', {}, nameOf(state, message.playerId)), el('p', {}, message.text)));
            lastId = message.id;
        }
        if (atEnd) log.scrollTop = log.scrollHeight;
        readOnly.hidden = chat.canSend;
        form.hidden = !chat.canSend;
        updateButton();
    };
}
