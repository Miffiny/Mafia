// Build nodes without HTML interpolation: player names are untrusted text.
export function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key,value] of Object.entries(attrs)) {
        if (value === null || value === undefined || value === false) continue;
        if (key === 'class') node.className = value;
        else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(),value);
        else if (key === 'disabled') node.disabled = value;
        else node.setAttribute(key,String(value));
    }
    for (const child of children.flat(Infinity)) {
        if (child === null || child === undefined || child === false) continue;
        node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
}
export const button = (label, onClick, options = {}) => el('button', { type:'button', class:`button ${options.class ?? ''}`, disabled:options.disabled, onClick, ...options.attrs }, label);
export const panel = (...children) => el('section',{class:'panel'},children);
export const text = (value, cls='muted') => el('p',{class:cls},value);
export const nameOf = (state,id) => state.players.find(p=>p.id===id)?.name ?? 'Невідомий гравець';
