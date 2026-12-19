'use client';

import {useMemo,type RefObject} from 'react';
import {RefreshCw} from 'lucide-react';
import {forecastDayForHour,conditionColor,conditionName,type Day,type Forecast,type Place} from '@/lib/weather';
import {WeatherIcon} from '@/components/weather-icons';
import type {Preferences} from '@/lib/preferences';
import {nightForecasts} from '@/lib/night-forecast';
import {dailySummary} from '@/lib/daily-summary';
import {clockUnits,percentUnits,rainUnits,rangeUnits,temperatureUnits,uvUnits,windUnits} from '@/lib/unit-conversions';
import {airTemperature,dailyTemperatures} from '@/lib/temperature';
import {ForecastGraph} from '@/components/forecast-graph';
import {ForecastSummary} from '@/components/forecast-summary';
import {LocationSubtitle} from '@/components/location-subtitle';
import {WeatherAlerts} from '@/components/weather-alerts';
import {PrecipitationChart} from '@/components/precipitation-chart';
import {MonthlyAverages} from '@/components/monthly-averages';

type View='hourly'|'daily';
type Props={place:Place;forecast:Forecast|null;prefs:Preferences;view:View;index:number;refreshId?:string;busy:boolean;error?:string;isOffline?:boolean;preview?:boolean;onOpenLocations?:()=>void;onViewChange?:(view:View)=>void;onSelect?:(index:number)=>void;onRetry?:()=>void;retryButton?:RefObject<HTMLButtonElement|null>};
const nothing=()=>{};
const percent=(value:number|undefined)=>value===undefined?'—':`${Math.round(value*100)}%`;

/** Active and neighboring cards share their actual forecast presentation. */
export function CityForecastContent({place,forecast,prefs,view,index,refreshId,busy,error='',isOffline=false,preview=false,onOpenLocations=nothing,onViewChange=nothing,onSelect=nothing,onRetry=nothing,retryButton}:Props){
 const date=(time:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('en-US',{timeZone:place.timezone,...options}).format(new Date(time));
 const temp=(value:number|undefined)=>value===undefined?'—':`${Math.round(prefs.unit==='F'?value*9/5+32:value)}°`;
 const nights=useMemo(()=>forecast?nightForecasts(forecast,place.timezone):[],[forecast,place.timezone]);
 const summarySizes=useMemo(()=>forecast?[...new Set([...forecast.daily.map((day,i)=>dailySummary(prefs.nightConditions?{...day,overnightConditionCode:nights[i]?.complete?nights[i].conditionCode:undefined}:day,prefs.unit,prefs.feelsLike)),...forecast.hourly.slice(0,72).map(hour=>conditionName(hour.conditionCode))])]:[],[forecast,nights,prefs.nightConditions,prefs.unit,prefs.feelsLike]);
 const selected=forecast?(view==='daily'?forecast.daily[index]||forecast.daily[0]:forecast.hourly[index]||forecast.hourly[0]):null,day=selected as Day|null;
 const wind=(value:number|undefined)=>value===undefined?'—':Math.round(prefs.wind==='mph'?value/1.609344:value),compass=(value:number|undefined)=>value===undefined?'':['N','NE','E','SE','S','SW','W','NW'][Math.round(value/45)%8],rain=(value:number|undefined)=>value===undefined?'—':`${(prefs.rain==='in'?value/25.4:value).toFixed(2)} ${prefs.rain}`,sunTime=(time:string|undefined)=>time?date(time,{hour:'numeric',minute:'2-digit'}):'—';
 const selectedDay=selected&&forecast?forecastDayForHour(forecast.daily,selected.time,place.timezone):undefined;
 const detailLabel=prefs.feelsLike?'Actual Temp':'Feels Like',detailRange=day&&view==='daily'?dailyTemperatures(day,!prefs.feelsLike):undefined;
 const detailTemperature=selected?(detailRange?`${temp(detailRange.high)} / ${temp(detailRange.low)}`:temp(airTemperature(selected,!prefs.feelsLike))):'—';
 const missingApparent=Boolean(prefs.feelsLike&&selected&&(view==='daily'?(dailyTemperatures(day!,true).high===undefined||dailyTemperatures(day!,true).low===undefined):airTemperature(selected,true)===undefined));
 const reserveApparentNotice=Boolean(prefs.feelsLike&&forecast&&(forecast.daily.some(day=>{const pair=dailyTemperatures(day,true);return pair.high===undefined||pair.low===undefined;})||forecast.hourly.slice(0,72).some(hour=>airTemperature(hour,true)===undefined)));
 const dewPointLabel=view==='daily'?'Avg. dew point':'Dew point',dewPoint=selected?(view==='daily'?(selected as Day).temperatureDewPointAverage:selected.temperatureDewPoint):undefined;
 const details=selected?[
  [detailLabel,detailTemperature,detailRange?rangeUnits(detailRange,prefs.unit):temperatureUnits(airTemperature(selected,!prefs.feelsLike),prefs.unit)],
  ['Sunrise',sunTime(selectedDay?.sunrise),clockUnits(selectedDay?.sunrise,place.timezone)],
  ['Precipitation',percent(selected.precipitationChance),percentUnits(selected.precipitationChance,true)],
  ['Sunset',sunTime(selectedDay?.sunset),clockUnits(selectedDay?.sunset,place.timezone)],
  ['Rain',rain(selected.precipitationAmount),rainUnits(selected.precipitationAmount,prefs.rain)],
  ['Wind',`${wind(selected.windSpeed)} ${prefs.wind} ${compass(selected.windDirection)}`,windUnits(selected.windSpeed,prefs.wind)],
  [dewPointLabel,temp(dewPoint),temperatureUnits(dewPoint,prefs.unit)],
  ['UV index',selected.uvIndex===undefined?'—':String(selected.uvIndex),uvUnits(selected.uvIndex)],
  ['Humidity',percent(selected.humidity),percentUnits(selected.humidity)],
  ['Cloud cover',percent(selected.cloudCover),percentUnits(selected.cloudCover)]
 ] as const:[];
 const summaryDay=day&&view==='daily'&&prefs.nightConditions?{...day,overnightConditionCode:nights[index]?.complete?nights[index].conditionCode:undefined}:day;
 return <><header className="location-heading"><button className="location-title" onClick={onOpenLocations}><h1>{place.name}</h1><LocationSubtitle place={place}/></button>{forecast&&<div className="current-temperature" data-units={temperatureUnits(airTemperature(forecast.current,prefs.feelsLike),prefs.unit)} role="img" aria-label={`${conditionName(forecast.current.conditionCode)}, ${prefs.feelsLike?'Feels Like ':''}${temp(airTemperature(forecast.current,prefs.feelsLike))}`} style={{color:conditionColor(forecast.current.conditionCode,forecast.current.daylight!==false,true)}}><WeatherIcon code={forecast.current.conditionCode} daylight={forecast.current.daylight} size={35}/><span>{temp(airTemperature(forecast.current,prefs.feelsLike))}</span></div>}</header>
 <div className="segmented forecast-range" aria-label="Forecast range"><button aria-pressed={view==='hourly'} onClick={()=>onViewChange('hourly')}>Hourly</button><button aria-pressed={view==='daily'} onClick={()=>onViewChange('daily')}>Daily</button></div>
 {busy&&!forecast?<div className="forecast-message" role="status"><RefreshCw size={25} className="spinning"/><h2>Getting your forecast</h2><p>Connecting to Apple Weather…</p></div>:error&&!forecast?<div className="forecast-message" role="alert"><h2>Forecast unavailable</h2><p>{error}</p>{!preview&&<button ref={retryButton} className="primary-button" onClick={onRetry}>Try again</button>}</div>:forecast&&<><ForecastGraph data={forecast} view={view} index={index} onSelect={onSelect} prefs={prefs} timezone={place.timezone} nights={nights}/>{selected&&<><ForecastSummary unit={prefs.unit} range={summaryDay?dailyTemperatures(summaryDay,prefs.feelsLike):undefined} text={view==='daily'?dailySummary(summaryDay!,prefs.unit,prefs.feelsLike):conditionName(selected.conditionCode)} color={conditionColor(selected.conditionCode,selected.daylight!==false,true)} sizingTexts={summarySizes} reserveNotice={reserveApparentNotice} notice={missingApparent?`Feels Like temperatures are unavailable for this ${view==='daily'?'day':'hour'}.`:undefined}/><dl className="weather-details">{details.map(([label,value,units])=><div key={label} data-units={units}><dt title={label===dewPointLabel&&view==='daily'?'5 AM–10 PM, local time':undefined}>{label}</dt><dd aria-label={label===detailLabel&&detailRange?`High ${temp(detailRange.high)}, low ${temp(detailRange.low)}`:label===dewPointLabel&&view==='daily'?`Average dew point from 5 AM to 10 PM, local time: ${dewPoint===undefined?'unavailable':temp(dewPoint)}`:undefined}>{value}</dd></div>)}</dl>
 {!preview&&forecast.source==='weatherkit'&&<WeatherAlerts alerts={forecast.alerts} status={forecast.alertsStatus} timezone={place.timezone} isOffline={isOffline} onRetry={onRetry}/>}
 <PrecipitationChart minutes={forecast.minutes} rain={prefs.rain}/>{!preview&&<MonthlyAverages place={place} prefs={prefs} refreshId={refreshId}/>}</>}</>}
 </>;
}
