export function createConnection(handlers) {
    // Do not buffer commands offline or retry mutations automatically.
    const socket=window.io({autoConnect:false});
    socket.on('connect',()=>handlers.connect());
    socket.on('disconnect',()=>handlers.disconnect());
    socket.on('connect_error',()=>handlers.error());
    socket.on('state',state=>handlers.state(state));
    return {
        get connected(){return socket.connected;},
        start(){socket.connect();},
        reconnect(){socket.disconnect();socket.connect();},
        close(){socket.disconnect();},
        async send(type,payload={}) {
            if(!socket.connected) return {ok:false,error:'OFFLINE'};
            try { return await socket.timeout(7000).emitWithAck('command',{type,payload}); }
            catch { return {ok:false,error:'ACK_TIMEOUT'}; }
        }
    };
}
