// Provider wall-clock convention, independent of the process TZ.
const lisbon=new Intl.DateTimeFormat('en-GB',{
 timeZone:'Europe/Lisbon',calendar:'gregory',numberingSystem:'latn',
 year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
});
export function validDay(value:string):boolean{
 return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
}
export function localStamp(ms:number):string{
 const p=Object.fromEntries(lisbon.formatToParts(ms).map(x=>[x.type,x.value]));
 return p.year.padStart(4,'0')+'-'+p.month+'-'+p.day+' '+p.hour+':'+p.minute+':'+p.second;
}
export function localDay(ms:number):string{return localStamp(ms).slice(0,10)}
function wallEpoch(ms:number):number{
 return Date.parse(localStamp(ms).replace(' ','T')+'Z');
}
// Strict calendar/time validation; explicit offsets are absolute instants.
// For a duplicated autumn hour choose the later instant (standard time).
// Reject nonexistent spring wall times instead of silently shifting them.
export function parseInstant(value:string):number{
 const m=/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(value);
 if(!m||!validDay(m[1]))return NaN;
 const [,day,h='00',min='00',sec='00',fraction='',zone]=m;
 if(Number(h)>23||Number(min)>59||Number(sec)>59)return NaN;
 const normalized=day+'T'+h+':'+min+':'+sec+fraction;
 if(zone)return Date.parse(normalized+zone);
 const wall=Date.parse(normalized+'Z');
 if(!Number.isFinite(wall))return NaN;
 const candidates=new Set<number>();
 // Sample both sides of any Lisbon offset transition near this date.
 for(const sample of [wall-86400000,wall,wall+86400000]){
  const offset=wallEpoch(sample)-Math.floor(sample/1000)*1000;
  const candidate=wall-offset;
  if(wallEpoch(candidate)===Math.floor(wall/1000)*1000)candidates.add(candidate);
 }
 return candidates.size?Math.max(...candidates):NaN;
}
export function temporalValue(value:string,calendar:boolean,dateOnly:boolean):number{
 if(dateOnly&&validDay(value))return Date.parse(value);
 const ms=parseInstant(value);
 if(!Number.isFinite(ms))return NaN;
 return calendar?Date.parse(localDay(ms)):ms;
}
