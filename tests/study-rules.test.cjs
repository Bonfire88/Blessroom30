const {test}=require('node:test');
const assert=require('node:assert/strict');
const {nextLesson,reminderDate,pageMarks,importSchedule}=require('../dist/study-rules.js');
const lessons=[{id:'m1',name:'Математика',day:0,start:540},{id:'m2',name:'Математика',day:0,start:660},{id:'m3',name:'Математика',day:2,start:600}];
test('next lesson uses system time, including a second lesson on the same day',()=>{
 const next=nextLesson(lessons,'Математика',new Date(2026,11,14,9,30));
 assert.equal(next.lessonId,'m2');assert.equal(new Date(next.date).getHours(),11);
});
test('at lesson start selects the following lesson; week and year roll over',()=>{
 assert.equal(nextLesson(lessons,'Математика',new Date(2026,11,14,11)).lessonId,'m3');
 const next=nextLesson([lessons[0]],'Математика',new Date(2026,11,31,12));
 assert.equal(new Date(next.date).getFullYear(),2027);assert.equal(new Date(next.date).getDate(),4);
 assert.equal(nextLesson([], 'Математика'),null);
});
test('two calendar days earlier preserves local lesson time',()=>{
 const due=new Date(2027,0,1,9,15),reminder=reminderDate(due);
 assert.equal(reminder.getFullYear(),2026);assert.equal(reminder.getMonth(),11);assert.equal(reminder.getDate(),30);assert.equal(reminder.getHours(),9);assert.equal(reminder.getMinutes(),15);
});
test('book ruler labels every ten percent without restricting page selection',()=>{
 assert.deepEqual(pageMarks(100).map(m=>m.page),[10,20,30,40,50,60,70,80,90,100]);
 assert.deepEqual(pageMarks(300).map(m=>m.page),[30,60,90,120,150,180,210,240,270,300]);
 assert.deepEqual(pageMarks(1),[{page:1,percent:10}]);
});
test('schedule import validates entire snapshot before replacing anything',()=>{
 const list=[{id:'one',name:'Математика',day:0,start:540,end:585,color:2}];
 assert.deepEqual(importSchedule(JSON.stringify({format:'blessroom.schedule',version:1,lessons:list})),list);
 assert.deepEqual(importSchedule(JSON.stringify(list)),list);
 assert.throws(()=>importSchedule(JSON.stringify({format:'other',lessons:list})));
 assert.throws(()=>importSchedule(JSON.stringify([...list,{...list[0],id:'two'}])));
 assert.throws(()=>importSchedule('[{"name":"broken"}]'));
});
