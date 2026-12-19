import {temperatureUnits} from '@/lib/unit-conversions';

type Props={unit:'F'|'C';range?:{high?:number;low?:number};text:string;color:string;sizingTexts:readonly string[];notice?:string;reserveNotice?:boolean};

// Keep the exact summary copy and line breaks. Use the unrounded high/low
// when the provider's text agrees with the corresponding forecast reading.
function withTemperatures(text:string,unit:Props['unit'],range:Props['range']){
 if(!range||!text.includes('°'))return text;
 const pair=[range.high,range.low];
 return text.split(/([−-]?\d+(?:\.\d+)?°(?:[CF]\b)?)/g).map((part,i)=>{
  if(i%2===0)return part;
  const shown=parseFloat(part.replace('−','-'));
  const scale=part.endsWith('F')?'F':part.endsWith('C')?'C':unit;
  const raw=pair[(i-1)/2];
  const celsius=raw!==undefined&&Math.round(scale==='F'?raw*9/5+32:raw)===shown?raw:scale==='F'?(shown-32)*5/9:shown;
  return <span key={i} data-units={temperatureUnits(celsius,scale)}>{part}</span>;
 });
}

/** Reserve the longest forecast copy in both ranges without clipping its visible text. */
export function ForecastSummary({text,unit,range,color,sizingTexts,notice,reserveNotice=false}:Props){
 return <div className="selection-summary" aria-live="polite">
  <div className="condition-copy">
   <h2 className="condition-heading" style={{color}}>{withTemperatures(text,unit,range)}</h2>
   <div className="condition-sizing" aria-hidden="true">{sizingTexts.map((copy,index)=><span className="condition-heading" key={index}>{copy}</span>)}</div>
  </div>
  {(notice||reserveNotice)&&<div className="summary-notice"><p>{notice}</p><p className="summary-notice-sizing" aria-hidden="true">Feels Like temperatures are unavailable for this hour.</p></div>}
 </div>;
}
