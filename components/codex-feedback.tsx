'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {createPortal} from 'react-dom';
import {X,Send,LoaderCircle} from 'lucide-react';
import {apiUrl} from '@/lib/api-client';
import {codexRequest,CodexRequestError,codexStatusText,codexDeliveryStatus,parseCodexConnection,parseCodexAttempt,parseCodexMessage,persistCodexAttempt,type CodexConnection,type CodexMessage,type CodexAttempt} from '@/lib/codex-client';
import './codex-feedback.css';

const connectionKey='wl-codex-connection-v1',draftKey='wl-codex-draft-v1',messageKey='wl-codex-message-v1',attemptKey='wl-codex-attempt-v1';
function save(key:string,value:string|null){try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{}}
function read(key:string):string|null{try{return localStorage.getItem(key);}catch{return null;}}
function storedJson(key:string):unknown{try{return JSON.parse(read(key)||'null');}catch{return null;}}
function resetViewport(element:HTMLDivElement|null){if(!element)return;delete element.dataset.keyboard;element.style.removeProperty('--keyboard-offset');element.style.removeProperty('--visual-height');}
function Robot(){return <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><path fill="currentColor" d="M14.5 5.5V3a1.5 1.5 0 0 1 3 0v2.5H23A5 5 0 0 1 28 10.5V12h1a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1v1.5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V23H3a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h1v-1.5a5 5 0 0 1 5-5Z"/><g fill="var(--surface)"><circle cx="11" cy="14.5" r="2.5"/><circle cx="21" cy="14.5" r="2.5"/><rect x="10" y="21" width="12" height="3" rx="1.5"/></g></svg>;}

export function CodexFeedback({hidden=false}:{hidden?:boolean}){
 const[mounted,setMounted]=useState(false),[open,setOpen]=useState(false),[draft,setDraft]=useState(''),[connection,setConnection]=useState<CodexConnection|null>(null),[message,setMessage]=useState<CodexMessage|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[deliveryError,setDeliveryError]=useState(''),[pairing,setPairing]=useState(false),[code,setCode]=useState('');
 const root=useRef<HTMLDivElement>(null),textarea=useRef<HTMLTextAreaElement>(null),pairInput=useRef<HTMLInputElement>(null),fab=useRef<HTMLButtonElement>(null),attempt=useRef<CodexAttempt|null>(null),operation=useRef<'send'|'pair'|'disconnect'|null>(null);
 const connectionRef=useRef(connection),messageRef=useRef(message);connectionRef.current=connection;messageRef.current=message;
 useEffect(()=>{setMounted(true);setConnection(parseCodexConnection(storedJson(connectionKey)));setDraft((read(draftKey)||'').slice(0,2000));attempt.current=parseCodexAttempt(storedJson(attemptKey));setMessage(parseCodexMessage(storedJson(messageKey)));},[]);
 useEffect(()=>{if(mounted)save(draftKey,draft||null);},[draft,mounted]);
 useEffect(()=>{if(hidden)setOpen(false);},[hidden]);
 useEffect(()=>{
  if(!open)return;
  const frame=requestAnimationFrame(()=>textarea.current?.focus());
  const close=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false);};
  document.addEventListener('pointerdown',close);return()=>{cancelAnimationFrame(frame);document.removeEventListener('pointerdown',close);};
 },[open]);
 useEffect(()=>{if(pairing)pairInput.current?.focus();},[pairing]);
 useEffect(()=>{
  if(!open)return;const viewport=window.visualViewport;
  const update=()=>{const height=viewport?.height||window.innerHeight,offset=Math.max(0,window.innerHeight-height-(viewport?.offsetTop||0));root.current?.style.setProperty('--keyboard-offset',`${offset}px`);root.current?.style.setProperty('--visual-height',`${height}px`);if(root.current)root.current.dataset.keyboard=offset>120?'true':'false';};
  const element=root.current;update();viewport?.addEventListener('resize',update);viewport?.addEventListener('scroll',update);window.addEventListener('resize',update);return()=>{viewport?.removeEventListener('resize',update);viewport?.removeEventListener('scroll',update);window.removeEventListener('resize',update);resetViewport(element);};
 },[open]);
 useEffect(()=>{
  if(!open||!connection||!message||!['queued','claimed'].includes(message.status))return;
  let cancelled=false,timer:ReturnType<typeof setTimeout>|undefined;const controller=new AbortController();
  const current=()=>!cancelled&&connectionRef.current?.deviceToken===connection.deviceToken&&messageRef.current?.id===message.id;
  const poll=async()=>{try{const result=await codexRequest(apiUrl(`/api/codex/messages?id=${encodeURIComponent(message.id)}`),{method:'GET',token:connection.deviceToken,signal:controller.signal});if(!current())return;const status=codexDeliveryStatus(result,message.id);setDeliveryError('');setMessage(previous=>{if(!previous||previous.id!==message.id)return previous;const next={...previous,status};save(messageKey,JSON.stringify(next));return next;});if(status==='queued'||status==='claimed')timer=setTimeout(poll,3000);}catch(reason){if(!current())return;if(reason instanceof CodexRequestError&&reason.status===401){save(connectionKey,null);connectionRef.current=null;setConnection(null);setDeliveryError('Reconnect this browser to check delivery.');}else if(reason instanceof CodexRequestError&&reason.status===404){setMessage(previous=>{if(!previous||previous.id!==message.id)return previous;const next={...previous,status:'needs-review' as const};save(messageKey,JSON.stringify(next));return next;});setDeliveryError('Delivery history is no longer available. Check this chat before resending.');}else{setDeliveryError('Cannot check delivery right now. Your message may still be queued.');timer=setTimeout(poll,8000);}}};
  void poll();return()=>{cancelled=true;controller.abort();if(timer)clearTimeout(timer);};
 },[open,connection,message?.id,message?.status]);
 async function send(connected=connection,fromPair=false){
  const text=draft.trim();if(!text||(operation.current&&!(fromPair&&operation.current==='pair')))return;
  if(!connected){setPairing(true);setError('');return;}
  operation.current='send';setBusy(true);setError('');
  try{
   if(attempt.current?.text!==text)attempt.current={id:crypto.randomUUID(),text,deviceId:connected.deviceId};
   const job=attempt.current!;
   if(job.deviceId!==connected.deviceId)throw new Error('This draft may already be queued through another connection. Check this chat before sending a revised message.');
   let durable=false;try{durable=persistCodexAttempt(attemptKey,job,localStorage);}catch{}
   if(!durable)throw new Error('Allow local storage in this browser before sending. Your draft is still here.');
   const result=await codexRequest(apiUrl('/api/codex/messages'),{token:connected.deviceToken,body:{id:job.id,text:job.text}});
   const status=codexDeliveryStatus(result,job.id),next={id:job.id,text:job.text,status};messageRef.current=next;setMessage(next);save(messageKey,JSON.stringify(next));setDeliveryError('');setDraft('');attempt.current=null;save(attemptKey,null);setPairing(false);
  }catch(reason){if(reason instanceof CodexRequestError&&reason.status===401){save(connectionKey,null);connectionRef.current=null;setConnection(null);setPairing(true);}setError(reason instanceof Error?reason.message:'Could not send. Try again.');}
  finally{operation.current=null;setBusy(false);}
 }
 async function pair(event:FormEvent){event.preventDefault();if(operation.current)return;operation.current='pair';setBusy(true);setError('');try{const result=await codexRequest(apiUrl('/api/codex/pair'),{body:{code}});const next=parseCodexConnection(result);if(!next)throw new Error('Could not connect this browser.');save(connectionKey,JSON.stringify(next));connectionRef.current=next;setConnection(next);setCode('');setPairing(false);if(draft.trim())await send(next,true);else requestAnimationFrame(()=>textarea.current?.focus());}catch(reason){setError(reason instanceof Error?reason.message:'Could not connect.');}finally{if(operation.current==='pair')operation.current=null;setBusy(false);}}
 async function disconnect(){if(!connection||operation.current)return;operation.current='disconnect';setBusy(true);setError('');try{const result=await codexRequest(apiUrl('/api/codex/pair'),{method:'DELETE',token:connection.deviceToken});if(result.disconnected!==true)throw new Error('Could not confirm disconnection. Try again.');save(connectionKey,null);connectionRef.current=null;setConnection(null);messageRef.current=null;setMessage(null);save(messageKey,null);setDeliveryError('');setPairing(false);}catch(reason){setError(reason instanceof Error?reason.message:'Could not disconnect.');}finally{operation.current=null;setBusy(false);}}
 function close(){resetViewport(root.current);setOpen(false);requestAnimationFrame(()=>fab.current?.focus({preventScroll:true}));}
 if(!mounted||hidden)return null;
 return createPortal(<div className="codex-feedback" ref={root} data-open={open?'true':'false'} data-pull-ignore onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();close();}}}>
  {open&&<section className="codex-composer" role="dialog" aria-label="Message this Codex chat"><header><h2>Message Codex</h2><button type="button" className="codex-close" aria-label="Close message" onClick={close}><X size={20}/></button></header>
   <form onSubmit={event=>{event.preventDefault();void send();}}><label className="visually-hidden" htmlFor="codex-message">Message this chat</label><textarea id="codex-message" ref={textarea} rows={3} maxLength={2000} placeholder="What should I change?" value={draft} onChange={event=>setDraft(event.target.value)} disabled={busy} enterKeyHint="enter"/><footer><span>{connection?'This chat · Mac companion':"Connect once to send to this chat"}</span><button className="codex-send" type="submit" disabled={!draft.trim()||busy} aria-label={connection?'Send to this chat':'Connect and send'}>{busy?<LoaderCircle className="spinning" size={19}/>:<Send size={19}/>}</button></footer></form>
   {pairing&&<form className="codex-pair" onSubmit={pair}><label htmlFor="codex-pair-code">Connect this browser</label><p>Enter the code from your Mac companion.</p><input id="codex-pair-code" ref={pairInput} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX" maxLength={18} value={code} onChange={event=>setCode(event.target.value)} disabled={busy}/><button type="submit" disabled={busy||code.replace(/[-\s]/g,'').length!==12}>{busy?'Connecting…':draft.trim()?'Connect & send':'Connect'}</button></form>}
   {message&&<p className="codex-delivery" role="status"><span className="codex-message-preview">Last message: “{message.text.length>100?`${message.text.slice(0,100)}…`:message.text}”</span>{codexStatusText(message.status)}</p>}{(error||deliveryError)&&<p className="codex-error" role="alert">{error||deliveryError}</p>}
   {connection?<button className="codex-connection" type="button" onClick={()=>void disconnect()} disabled={busy}>Disconnect this browser</button>:!pairing&&<button className="codex-connection" type="button" onClick={()=>{setPairing(true);setError('');}}>Connect to this chat</button>}
  </section>}
  <button type="button" ref={fab} className="codex-fab" aria-label={open?'Close Codex message':'Message this Codex chat'} aria-expanded={open} onClick={()=>{if(open)close();else setOpen(true);setError('');}}><Robot/></button>
 </div>,document.body);
}
