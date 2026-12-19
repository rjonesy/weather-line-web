import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dailyGraphLabels} from '../lib/holidays.ts';

function label(date: string) {
  return dailyGraphLabels([{time: date + 'T12:00:00Z'}], 'America/Chicago')[0];
}

test('only the ten selected holidays replace the weekday in a full year', () => {
  const dates = Array.from({length:365}, (_,i) => new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10));
  const days = dailyGraphLabels(dates.map(date => ({time:date+'T12:00:00Z'})), 'America/New_York');
  assert.deepEqual(days.flatMap((d,i) => d.holiday ? [[dates[i],d.label,d.holiday]] : []), [
    ['2026-01-01','🎉','New Year’s Day'],
    ['2026-02-14','❤️','Valentine’s Day'],
    ['2026-04-05','🐰','Easter'],
    ['2026-05-25','🇺🇸','Memorial Day'],
    ['2026-07-04','🎆','Independence Day'],
    ['2026-09-07','🛠️','Labor Day'],
    ['2026-10-31','🎃','Halloween'],
    ['2026-11-26','🦃','Thanksgiving'],
    ['2026-12-25','🎄','Christmas Day'],
    ['2026-12-31','🥂','New Year’s Eve'],
  ]);
});

test('Monday holidays move across the full date range and Thanksgiving is the fourth Thursday', () => {
  assert.equal(label('2027-05-31').label,'🇺🇸');
  assert.equal(label('2027-05-24').label,'M');
  assert.equal(label('2025-09-01').label,'🛠️');
  assert.equal(label('2025-09-08').label,'M');
  assert.equal(label('2024-11-28').label,'🦃');
  assert.equal(label('2029-11-22').label,'🦃');
  assert.equal(label('2029-11-29').label,'T');
});

test('Easter follows the Gregorian calendar in March and April, including late exceptions', () => {
  for (const date of ['2025-04-20','2027-03-28','2028-04-16','2029-04-01','2038-04-25','2049-04-18'])
    assert.equal(label(date).label,'🐰',date);
  assert.equal(label('2049-04-25').label,'S');
  assert.equal(label('2028-02-29').label,'T');
});

test('an observed day off never replaces an ordinary Friday or Monday', () => {
  assert.equal(label('2026-07-03').label,'F');
  assert.equal(label('2027-07-05').label,'M');
  assert.equal(label('2027-12-24').label,'F');
});

test('one forecast instant uses the correct local calendar date on both sides of midnight', () => {
  const instants=[{time:'2026-12-25T06:00:00Z'},{time:'2027-01-01T06:00:00Z'}];
  const local=(zone:string)=>dailyGraphLabels(instants,zone).map(d=>[d.label,d.day]);
  assert.deepEqual(local('America/New_York'),[['🎄','25'],['🎉','1']]);
  assert.deepEqual(local('America/Los_Angeles'),[['T','24'],['🥂','31']]);
});
