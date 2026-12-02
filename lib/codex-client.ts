export type CodexConnection={deviceToken:string;deviceId:string};
export type CodexMessageStatus='queued'|'claimed'|'sent'|'needs-review'|'expired';
export type CodexMessage={id:string;text:string;status:CodexMessageStatus};
export type CodexAttempt={id:string;text:string;deviceId?:string};
const statuses=new Set<CodexMessageStatus>(['queued','claimed','sent','needs-review','expired']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parseCodexAttempt(value:unknown):CodexAttempt|null{
 if(!value||typeof value!=='object')return null;
 const job=value as CodexAttempt;
 if(typeof job.id!=='string'||!uuid.test(job.id)||typeof job.text!=='string'||!job.text.trim()||job.text.length>2000||job.text.includes('\0')||(job.deviceId!==undefined&&(typeof job.deviceId!=='string'||!job.deviceId||job.deviceId.length>100)))return null;
 return {id:job.id,text:job.text,...(job.deviceId?{deviceId:job.deviceId}:{})};
}
export function parseCodexMessage(value:unknown):CodexMessage|null{
 const job=parseCodexAttempt(value),status=value&&typeof value==='object'?parseCodexStatus((value as CodexMessage).status):null;
 return job&&status?{id:job.id,text:job.text,status}:null;
}
export function codexDeliveryStatus(value:unknown,expectedId:string):CodexMessageStatus{
 const result=value&&typeof value==='object'?value as Record<string,unknown>:{};
 const status=parseCodexStatus(result.status);
 if(result.id!==expectedId||!status)throw new Error('The delivery response was incomplete. Try again to check this request.');
 return status;
}
export function persistCodexAttempt(key:string,job:CodexAttempt,storage:Pick<Storage,'getItem'|'setItem'>):boolean{
 try{const serialized=JSON.stringify(job);storage.setItem(key,serialized);return storage.getItem(key)===serialized;}catch{return false;}
}
export function parseCodexConnection(value:unknown):CodexConnection|null{
 if(!value||typeof value!=='object')return null;
 const c=value as CodexConnection;
 return typeof c.deviceToken==='string'&&/^[A-Za-z0-9_-]{43}$/.test(c.deviceToken)&&typeof c.deviceId==='string'&&c.deviceId.length>0&&c.deviceId.length<=100?{deviceToken:c.deviceToken,deviceId:c.deviceId}:null;
}
export function codexStatusText(status:CodexMessageStatus):string{
 return {queued:'Queued for Mac',claimed:'Sending to Codex…',sent:'Sent to Codex','needs-review':'Delivery needs review — check this chat before retrying.',expired:'Message expired before it was sent.'}[status];
}
export class CodexRequestError extends Error{readonly status:number;constructor(message:string,status:number){super(message);this.status=status;}}
export async function codexRequest(url:string,{token,method='POST',body,signal}:{token?:string;method?:string;body?:unknown;signal?:AbortSignal},fetcher:typeof fetch=fetch):Promise<Record<string,unknown>>{
 const timeout=AbortSignal.timeout(15000);
 const response=await fetcher(url,{method,headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:`Bearer ${token}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),credentials:'omit',cache:'no-store',signal:signal?AbortSignal.any([signal,timeout]):timeout});
 let result:Record<string,unknown>={};try{const value:unknown=await response.json();if(value&&typeof value==='object'&&!Array.isArray(value))result=value as Record<string,unknown>;}catch{}
 if(!response.ok)throw new CodexRequestError(typeof result.error==='string'?result.error.slice(0,240):'Could not connect. Try again.',response.status);
 return result;
}
export function parseCodexStatus(value:unknown):CodexMessageStatus|null{return typeof value==='string'&&statuses.has(value as CodexMessageStatus)?value as CodexMessageStatus:null;}
