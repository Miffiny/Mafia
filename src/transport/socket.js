import { Server } from 'socket.io';
export function attachSocketServer(http, core) {
    const io = new Server(http, { maxHttpBufferSize: 8 * 1024, allowRequest: (req,cb) => {
        const origin = req.headers.origin;
        // Same-origin browser requests; non-browser clients still require session authorization.
        if (!origin) return cb(null,true);
        try { const u = new URL(origin); cb(null, ['http:','https:'].includes(u.protocol) && u.host === req.headers.host); }
        catch { cb(null,false); }
    } });
    io.on('connection', socket => {
        let windowStart = Date.now(), count = 0;
        socket.on('command', (command, ack) => {
            if (typeof ack !== 'function') return;
            if (Date.now() - windowStart >= 1000) { windowStart = Date.now(); count = 0; }
            if (++count > 20) return ack({ ok:false,error:'RATE_LIMIT' });
            try { ack(core.dispatch(socket.id,command)); }
            catch { ack({ ok:false,error:'INTERNAL_ERROR' }); }
        });
        socket.on('disconnect', () => core.disconnect(socket.id));
    });
    return io;
}
