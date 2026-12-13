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
test('short adjacent lessons remain readable and invert correctly to exact minutes',()=>{
 const {geometry}=require('../dist/schedule.js');
 const items=[{start:540,end:545},{start:545,end:555},{start:600,end:620}];
 const g=geometry(items,480,1145,600);
 for(const item of items){assert.ok(g.y(item.end)-g.y(item.start)>=47.999);assert.ok(Math.abs(g.at(g.y(item.start))-item.start)<.00001);}
 assert.ok(g.y(545)<=g.y(555));assert.ok(Math.abs(g.height-600)<.0001);
 const dense=geometry(Array.from({length:20},(_,i)=>({start:480+i*5,end:485+i*5})),480,1145,400);
 assert.ok(dense.height>400);assert.ok(dense.y(485)-dense.y(480)>=47.999);
});
test('export retains a dated versioned snapshot with lesson colors',()=>{
 const {exportSchedule}=require('../dist/schedule.js'),items=[{...lesson,color:3}],now=new Date(2026,11,13,12);
 const result=exportSchedule(items,now),data=JSON.parse(result.json);
 assert.equal(result.filename,'Blessroom-2026-12-13.json');assert.equal(data.format,'blessroom.schedule');assert.equal(data.version,1);assert.deepEqual(data.lessons,items);assert.equal(data.exportedAt,now.toISOString());
});
