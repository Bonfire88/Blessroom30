const {test}=require('node:test'),assert=require('node:assert/strict');
const {notificationPlan,splitLinks}=require('../dist/study-rules.js');
const Backup=require('../dist/study-backup.js'),zip=require('../dist/vendor/fflate.js');
test('custom notification text keeps the Blessroom title',()=>{
 const h={id:'one',subject:'Математика',text:'Задачи',date:new Date(2026,11,16,10).toISOString()};const request=notificationPlan([h],[],{customText:'Пора сделать домашнюю работу!'},new Date(2026,11,13,7))[0];assert.equal(request.title,'Blessroom');assert.equal(request.body,'Пора сделать домашнюю работу!');
});
test('grade records are tied to an exact occurrence and reject impossible dates',()=>{
 const {readGrades}=require('../dist/study-rules.js'),grade={id:'g1',lessonId:'l',subject:'Математика',date:'2026-12-13',start:600,value:'5'};
 assert.equal(readGrades([grade,{...grade,id:'g2',date:'2026-12-20',value:'10'}],true).length,2);assert.throws(()=>readGrades([{...grade,date:'2026-02-30'}],true));assert.throws(()=>readGrades([grade,{...grade,id:'g2'}],true));
});
test('hundred-point scores use inclusive thresholds and preserve comments',()=>{
 const {gradeScore,gradeBand,readGrades}=require('../dist/study-rules.js');
 for(const [value,band] of [[0,'low'],[69.9,'low'],[70,'mid'],[89.9,'mid'],[90,'high'],[100,'high']]){assert.equal(gradeScore(value),value);assert.equal(gradeBand(value),band);}
 for(const invalid of ['',-1,101,'A','NaN'])assert.equal(gradeScore(invalid),null);
 const grade={id:'g',lessonId:'l',subject:'Математика',date:'2026-12-13',start:600,value:'95',comment:'Отличная работа, разобрать задачу 4'};assert.equal(readGrades([grade],true)[0].comment,grade.comment);
});
test('links are extracted once into a safe separate block',()=>{
 const result=splitLinks('Решить задачи\nhttps://example.com/test.\nФайл www.example.org/a\nhttps://example.com/test');
 assert.equal(result.links.length,2);assert.deepEqual(result.links.map(l=>l.url),['https://example.com/test','https://www.example.org/a']);assert.doesNotMatch(result.text,/https:\/\/|www\./);assert.match(result.text,/Решить задачи/);
 assert.deepEqual(splitLinks('javascript:alert(1)').links,[]);
});
test('reminders honor advance period, repeat interval, completion and quiet lessons',()=>{
 const now=new Date(2026,11,14,7),due=new Date(2026,11,16,10),h={id:'one',subject:'Математика',text:'Задачи',date:due.toISOString(),done:false};
 const schedule=[{day:0,start:540,end:600},{day:0,start:600,end:645}];
 const list=notificationPlan([h],schedule,{leadValue:2,leadUnit:'day',repeatEnabled:true,repeatValue:6,repeatUnit:'hour'},now);
 assert.equal(new Date(list[0].date).getDate(),14);assert.equal(new Date(list[0].date).getHours(),10);assert.equal(new Date(list[1].date)-new Date(list[0].date),6*3600000);
 const quiet=notificationPlan([h],schedule,{leadValue:2,leadUnit:'day',quietLessons:true},now);assert.equal(new Date(quiet[0].date).getHours(),10);assert.equal(new Date(quiet[0].date).getMinutes(),45);
 assert.equal(notificationPlan([{...h,done:true}],schedule,{},now).length,0);
 assert.ok(list.every(r=>new Date(r.date)<=due));assert.ok(notificationPlan([h],[],{leadValue:30,repeatEnabled:true,repeatValue:1,repeatUnit:'hour'},now).length<=60);
});
test('late reminder tokens stay stable across refreshes',()=>{
 const h={id:'one',subject:'Математика',text:'Задачи',date:new Date(2026,11,16,10).toISOString()};
 const first=notificationPlan([h],[],{},new Date(2026,11,15,7))[0],second=notificationPlan([h],[],{},new Date(2026,11,15,8))[0];assert.equal(first.immediate,true);assert.equal(first.token,second.token);
});
test('full backup round trip includes binary attachments, textbooks and settings',async()=>{
 const file={id:'photo',name:'photo.png',type:'image/png',photo:true},book={id:'book',name:'book.pdf',subject:'Математика',position:{bookPage:5}};
 const lesson={id:'l',name:'Математика',day:0,start:540,end:585,color:2},homework=[{id:'hw',lessonId:'l',subject:'Математика',text:'Задачи https://example.com',files:[file],date:new Date(2026,11,16,10).toISOString(),done:false}];
 const state={homework,books:[book],grades:[{id:'g1',lessonId:'l',subject:'Математика',date:'2026-12-13',start:540,value:'95',comment:'Комментарий к работе'}],theme:'deep-forest',librarySubjects:['Математика'],notifications:true,reminders:{leadValue:3,repeatEnabled:true,repeatValue:4,repeatUnit:'hour',quietLessons:true,customText:'Авторский текст'}};
 const source=new Map([['photo',new Uint8Array([0,255,128,1])],['book',new Uint8Array([37,80,68,70])]]);
 for(const scope of ['homework','all']){const bytes=await Backup.create(scope,[lesson],state,'name-first',async id=>source.get(id));const {manifest:m,archive}=Backup.open(bytes);assert.deepEqual(m.lessons,[lesson]);assert.equal(m.homework[0].files[0].name,'photo.png');assert.deepEqual(archive[m.fileEntries[0].path],source.get('photo'));if(scope==='all'){assert.equal(m.books[0].position.bookPage,5);assert.equal(m.settings.notifications,true);assert.equal(m.settings.reminders.repeatValue,4);assert.equal(m.settings.layout,'name-first');assert.equal(m.settings.theme,undefined);assert.equal(m.grades[0].value,'95');assert.equal(m.grades[0].comment,'Комментарий к работе');assert.equal(m.settings.reminders.customText,'Авторский текст');}else assert.equal(m.books.length,0);}
});
test('backup rejects missing media before any import can change live data',async()=>{
 const manifest={format:'blessroom.backup',version:2,scope:'homework',lessons:[],homework:[],fileEntries:[{id:'missing',path:'files/0'}]};const bytes=zip.zipSync({'manifest.json':zip.strToU8(JSON.stringify(manifest))});assert.throws(()=>Backup.open(bytes),/отсутствует файл/);
});
test('legacy theme preferences are ignored while restoring other settings',()=>{
 const result=Backup.validateManifest({format:'blessroom.backup',version:2,scope:'all',lessons:[],homework:[],books:[],grades:[],fileEntries:[],librarySubjects:[],settings:{theme:'deep-forest',notifications:true,reminders:{customText:'Мой текст'},layout:'name-first'}},{});
 assert.equal(result.settings.theme,undefined);assert.equal(result.settings.notifications,true);assert.equal(result.settings.reminders.customText,'Мой текст');assert.equal(result.settings.layout,'name-first');
});
