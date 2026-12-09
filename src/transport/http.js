import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
export function createHttpApp(core) {
    const app = express(); app.disable('x-powered-by');
    app.use((_req,res,next) => { res.set('Cache-Control','no-store'); res.set('X-Content-Type-Options','nosniff'); next(); });
    const publicDir = fileURLToPath(new URL('../../public/', import.meta.url));
    app.use(express.static(publicDir));
    app.get('/health', (_req,res) => res.json({ ok:true }));
    app.get('/', (_req,res) => res.json({ service:'mafia', protocol:'Socket.IO', frontend:false }));
    app.get('/room/:id', (req,res) => {
        if (!core.hasRoom(req.params.id)) return res.status(404).json({ error:'ROOM_NOT_FOUND' });
        const index = path.join(publicDir,'index.html');
        if (existsSync(index)) return res.sendFile(index);
        res.json({ roomId:req.params.id });
    });
    return app;
}
