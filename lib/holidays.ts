type Holiday = {name: string; emoji: string};

// Actual calendar dates only. A Friday or Monday off doesn't move the icon.
const fixed: Partial<Record<string, Holiday>> = {
  '1-1': {name: 'New Year’s Day', emoji: '🎉'},
  '2-14': {name: 'Valentine’s Day', emoji: '❤️'},
  '7-4': {name: 'Independence Day', emoji: '🎆'},
  '10-31': {name: 'Halloween', emoji: '🎃'},
  '12-25': {name: 'Christmas Day', emoji: '🎄'},
  '12-31': {name: 'New Year’s Eve', emoji: '🥂'},
};

// Gregorian Easter (Meeus/Jones/Butcher), expressed as a day in March or April.
function isEaster(year: number, month: number, day: number) {
  const cycle = year % 19;
  const century = Math.floor(year / 100);
  const withinCentury = year % 100;
  const lunarCorrection = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const epact = (19 * cycle + century - Math.floor(century / 4) - lunarCorrection + 15) % 30;
  const offset = (32 + 2 * (century % 4) + 2 * Math.floor(withinCentury / 4) - epact - withinCentury % 4) % 7;
  const correction = Math.floor((cycle + 11 * epact + 22 * offset) / 451);
  const date = epact + offset - 7 * correction + 114;
  return month === Math.floor(date / 31) && day === date % 31 + 1;
}

function holidayFor(year: number, month: number, day: number, weekday: string): Holiday | undefined {
  if ((month === 3 || month === 4) && weekday === 'Sunday' && isEaster(year, month, day))
    return {name: 'Easter', emoji: '🐰'};
  if (month === 5 && weekday === 'Monday' && day >= 25)
    return {name: 'Memorial Day', emoji: '🇺🇸'};
  if (month === 9 && weekday === 'Monday' && day <= 7)
    return {name: 'Labor Day', emoji: '🛠️'};
  if (month === 11 && weekday === 'Thursday' && day >= 22 && day <= 28)
    return {name: 'Thanksgiving', emoji: '🦃'};
  return fixed[`${month}-${day}`];
}

/** Derive the weekday, date and holiday from the same local day in each city. */
export function dailyGraphLabels(days: readonly {time: string}[], timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'long',
  });
  return days.map(({time}) => {
    const parts = formatter.formatToParts(new Date(time));
    const part = (type: string) => parts.find(p => p.type === type)!.value;
    const weekday = part('weekday'), day = part('day');
    const holiday = holidayFor(Number(part('year')), Number(part('month')), Number(day), weekday);
    return {label: holiday?.emoji ?? weekday[0], day, holiday: holiday?.name};
  });
}
