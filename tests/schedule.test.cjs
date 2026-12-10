const {test}=require('node:test');const assert=require('node:assert/strict');const {validate,read,bounds,toMinutes,time}=require('../dist/schedule.js');
const lesson={id:'a',day:0,name:'Математика',start:510,end:600};
test('adjacent lessons are allowed, overlaps are rejected only on same day',()=>{assert.equal(validate({...lesson,id:'b',start:600,end:690},[lesson]),'');assert.match(validate({...lesson,id:'b',start:599,end:690},[lesson]),/уже есть/);assert.equal(validate({...lesson,id:'b',day:1},[lesson]),'');assert.equal(validate({...lesson,end:620},[lesson]),'');});
test('reject empty subjects, invalid and reversed intervals',()=>{for(const patch of [{name:' '},{start:NaN},{end:NaN},{start:-1},{end:1440},{start:600,end:600},{start:610,end:600}])assert.notEqual(validate({...lesson,...patch},[]),'');});
test('restores only valid records and ignores corrupted or overlapping storage',()=>{assert.deepEqual(read('{bad'),[]);assert.deepEqual(read('{}'),[]);assert.deepEqual(read(JSON.stringify([lesson,{...lesson,id:'b'},{...lesson,id:'c',day:8},null])),[lesson]);assert.equal(read(JSON.stringify([{...lesson,name:'<script>alert(1)</script>'}]))[0].name,'<script>alert(1)</script>');});
test('time bounds keep 19:05 exactly and never round the final lesson up',()=>{assert.deepEqual(bounds([]),{start:480,end:1145});assert.deepEqual(bounds([{...lesson,start:15,end:1439}]),{start:0,end:1439});assert.deepEqual(bounds([{...lesson,end:1145}]),{start:480,end:1145});assert.equal(time(510),'08:30');assert.equal(toMinutes('08:30'),510);assert.ok(Number.isNaN(toMinutes('oops')));});

test('moving a lesson rejects an occupied destination without changing the original',()=>{const target={...lesson,id:'b',day:1};const moved={...lesson,day:1};assert.match(validate(moved,[lesson,target]),/уже есть/);assert.equal(lesson.day,0);assert.equal(validate({...lesson,day:2},[lesson,target]),'');});

test('date navigation crosses weeks, leap days and year boundaries in local time',()=>{const {dateKey,shiftDate,weekday}=require('../dist/schedule.js');assert.equal(dateKey(shiftDate(new Date(2026,11,31),1)),'2027-01-01');assert.equal(dateKey(shiftDate(new Date(2024,2,1),-1)),'2024-02-29');assert.equal(weekday(new Date(2026,11,7)),0);assert.equal(weekday(new Date(2026,11,6)),6);});


test('lesson colors survive storage and moving; legacy records keep their existing fields',()=>{
  for(let color=0;color<5;color++){
    const original={...lesson,color};assert.deepEqual(read(JSON.stringify([original])),[original]);
    assert.deepEqual(read(JSON.stringify([{...original,day:3}]))[0],{...original,day:3});
  }
  assert.deepEqual(read(JSON.stringify([lesson])),[lesson]);
  for(const color of [-1,5,'2',null])assert.deepEqual(read(JSON.stringify([{...lesson,color}])),[lesson]);
});

test('export creates a dated, versioned snapshot of every day and color',()=>{
  const {exportSchedule}=require('../dist/schedule.js');
  const now=new Date(2026,11,10,12);
  const lessons=[{id:'m',day:0,name:'Сольфеджио',start:540,end:585,color:0},{id:'s',day:6,name:'Хор',start:960,end:1055,color:4}];
  const before=JSON.stringify(lessons);
  const result=exportSchedule(lessons,now);
  assert.equal(result.filename,'Blessroom-2026-12-10.json');
  assert.deepEqual(JSON.parse(result.json),{format:'blessroom.schedule',version:1,exportedAt:now.toISOString(),lessons});
  assert.equal(JSON.stringify(lessons),before);
  assert.deepEqual(JSON.parse(exportSchedule([],now).json).lessons,[]);
});
