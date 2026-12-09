const prefix = 'mafia.session.';
export function routeRoom() {
    const match = /^\/room\/([A-Za-z0-9_-]+)\/?$/.exec(location.pathname);
    return match?.[1] ?? null;
}
export function loadSession(roomId) {
    if (!roomId) return null;
    try { const s = JSON.parse(sessionStorage.getItem(prefix+roomId)); return s?.roomId===roomId && typeof s.token==='string' ? s : null; }
    catch { return null; }
}
export function saveSession(session) {
    try { sessionStorage.setItem(prefix+session.roomId,JSON.stringify(session)); return true; }
    catch { return false; }
}
export function forgetSession(roomId) { try { sessionStorage.removeItem(prefix+roomId); } catch {} }
export const roomPath = id => `/room/${encodeURIComponent(id)}`;
