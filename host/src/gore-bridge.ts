import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import type {Server, Socket} from 'socket.io';

const xyz=z.tuple([z.number().finite(),z.number().finite(),z.number().finite()]);
export const goreTrigger=z.object({
  event:z.literal('gore_trigger'),type:z.enum(['slice','gib','splatter','tear']),
  position:xyz.refine(v=>v.every(n=>Math.abs(n)<=32)),
  normal:xyz.refine(v=>Math.abs(Math.hypot(...v)-1)<.02),
  force:z.number().finite().positive().max(40),source:z.enum(['haunt_ar','troll_os'])
}).strict();
const packet=z.object({window:z.string().max(64),trigger:goreTrigger}).strict();

// Separate namespace, no game seat, commands, snapshots or private player data.
// The transport envelope is a round fence. The six-field event remains portable.
export function createGoreBridge(
  io:Server,
  scope:()=>string|null,
  phones:()=>Socket[],
  onDesktopGore?:(type:string)=>void,
) {
  const desktop=io.of('/gore');
  const code=process.env.HAUNT_GORE_PAIR || randomBytes(12).toString('hex');
  if (!process.env.HAUNT_GORE_PAIR) console.log('[HAUNT] Troll OS pairing code (local only) '+code);
  let previous:string|null=null, token:string|null=null;
  const sync=()=>{
    const current=scope();
    if(current!==previous){
      previous=current;
      token=current?randomBytes(12).toString('hex'):null;
      desktop.emit('gore_window',token);
    }
    return token;
  };
  const budgets=new WeakMap<Socket,number[]>();
  function read(socket:Socket,data:unknown,source:'haunt_ar'|'troll_os'){
    if (!sync()) return;
    const now=performance.now(),recent=(budgets.get(socket)??[]).filter(t=>now-t<1000);
    if(recent.length>=6)return;
    recent.push(now);budgets.set(socket,recent);
    const check=packet.safeParse(data);
    if(check.success && check.data.window===token && check.data.trigger.source===source) return check.data;
  }
  desktop.use((s,next)=>{
    const address=s.handshake.address,origin=s.handshake.headers.origin;
    if(!['::1','127.0.0.1','::ffff:127.0.0.1'].includes(address) ||
       (origin && origin!=='null' && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) ||
       code.length<12 || s.handshake.auth?.code!==code || desktop.sockets.size>=1)
      return next(new Error('Pairing refused'));
    next();
  });
  desktop.on('connection',s=>{
    s.emit('gore_window',sync());
    s.on('gore_trigger',raw=>{
      const msg=read(s,raw,'troll_os');
      if(msg) {
        onDesktopGore?.(msg.trigger.type);
        for(const phone of phones()) phone.volatile.emit('gore_trigger',msg);
      }
    });
  });
  return {sync,phone(socket:Socket,raw:unknown){
    const msg=read(socket,raw,'haunt_ar');
    if(msg) desktop.volatile.emit('gore_trigger',msg);
  }};
}
