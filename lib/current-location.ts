import type {Place} from './weather.ts';

export type StreetAddressState = {key:string;value:string|null;busy:boolean};

export function beginStreetAddressLookup(previous:StreetAddressState|null,key:string):StreetAddressState{
  return {key,value:previous?.key===key?previous.value:null,busy:true};
}

/** A failed refresh may retain only an address verified for this exact GPS fix. */
export function finishStreetAddressLookup(previous:StreetAddressState|null,key:string,value:string|null):StreetAddressState|null{
  return previous?.key===key?{key,value:value||previous.value,busy:false}:previous;
}

/** Addresses are display-only; never replace the GPS fix used for weather. */
export function locationCoordinateKey(place: Pick<Place,'latitude'|'longitude'>): string {
  return `${place.latitude},${place.longitude}`;
}

export function streetAddressFromResponse(value: unknown): string | null {
  if (!value || typeof value !== 'object' || !('address' in value)) return null;
  const address = (value as {address: unknown}).address;
  if (typeof address !== 'string') return null;
  const text = address.trim();
  if (!text || text.length > 200 || /[\r\n\u0000-\u001f]/.test(text)
    || /°|^-?\d+(?:\.\d+)?\s*[NS]?\s*[,;\s]\s*-?\d+(?:\.\d+)?\s*[EW]?$/i.test(text)) return null;
  return text;
}

export async function loadStreetAddress(url: string, place: Pick<Place,'latitude'|'longitude'>, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<string | null> {
  for(let attempt=0;attempt<2;attempt++){
    signal.throwIfAborted();
    try{
      const response = await fetcher(url, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({latitude:place.latitude,longitude:place.longitude}),
        cache:'no-store', credentials:'omit', signal,
      });
      if(!response.ok){
        if(attempt===0&&[408,500,502,503,504].includes(response.status)){await addressRetryDelay(signal);continue;}
        return null;
      }
      return streetAddressFromResponse(await response.json());
    }catch(error){
      signal.throwIfAborted();
      if(attempt>0)throw error;
      await addressRetryDelay(signal);
    }
  }
  return null;
}

function addressRetryDelay(signal:AbortSignal):Promise<void>{
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},300);
    const abort=()=>{clearTimeout(timer);reject(signal.reason);};
    signal.addEventListener('abort',abort,{once:true});
  });
}
