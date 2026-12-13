(function(root){
  const rules=typeof module!=='undefined'?require('./study-rules.js'):root.StudyRules;
  const zip=typeof module!=='undefined'?require('./vendor/fflate.js'):root.fflate;
  const themes=typeof module!=='undefined'?require('./themes.js'):root.GridThemes;
  const validText=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max;
  function validateManifest(m,archive){
    if(!m||m.format!=='blessroom.backup'||m.version!==2||!['homework','all'].includes(m.scope))throw new Error('Это не резервная копия Blessroom.');
    const lessons=rules.importSchedule(JSON.stringify(m.lessons));
    const files=new Map();if(!Array.isArray(m.fileEntries)||m.fileEntries.length>2000)throw new Error('Некорректный список файлов.');
    for(const f of m.fileEntries){if(!validText(f.id,180)||files.has(f.id)||!/^files\/\d+$/.test(f.path)||!archive[f.path])throw new Error('В резервной копии отсутствует файл.');files.set(f.id,{id:f.id,path:f.path});}
    function file(f){if(!f||!validText(f.id,180)||!validText(f.name,500)||!files.has(f.id))throw new Error('Некорректное вложение.');return {id:f.id,name:f.name,type:typeof f.type==='string'?f.type:'',...(f.photo?{photo:true}:{})};}
    if(!Array.isArray(m.homework)||m.homework.length>5000)throw new Error('Некорректный список ДЗ.');const ids=new Set();
    const homework=m.homework.map(h=>{if(!h||!validText(h.id,180)||ids.has(h.id)||!validText(h.subject,80)||typeof h.text!=='string'||h.text.length>1048576||!Number.isFinite(+new Date(h.date))||!Array.isArray(h.files)||h.files.length>500)throw new Error('Некорректное домашнее задание.');ids.add(h.id);return {id:h.id,lessonId:typeof h.lessonId==='string'?h.lessonId:'',subject:h.subject,text:h.text,date:new Date(h.date).toISOString(),done:h.done===true,files:h.files.map(file)};});
    let books=[],grades=[],librarySubjects=[],settings;
    if(m.scope==='all'){
      if(!Array.isArray(m.books)||m.books.length>2000||!Array.isArray(m.librarySubjects)||!m.librarySubjects.every(n=>validText(n,80)))throw new Error('Некорректная библиотека.');
      books=m.books.map(b=>{const f=file(b);if(!validText(b.subject,80))throw new Error('Некорректный предмет.');return {...f,subject:b.subject,...(Number.isFinite(b.font)?{font:Math.max(12,Math.min(36,b.font))}:{}),...(Number.isInteger(b.position?.bookPage)&&b.position.bookPage>=0?{position:{bookPage:b.position.bookPage}}:{})};});librarySubjects=[...new Set(m.librarySubjects)];
      grades=rules.readGrades(m.grades,true);settings={notifications:m.settings?.notifications===true,reminders:rules.reminderSettings(m.settings?.reminders),theme:themes.resolve(m.settings?.theme).id,layout:m.settings?.layout==='name-first'?'name-first':'time-first'};
    }
    return {scope:m.scope,lessons,homework,books,grades,librarySubjects,settings,fileEntries:[...files.values()]};
  }
  async function create(scope,lessons,state,layout,readFile){
    const selected=[...state.homework.flatMap(h=>h.files),...(scope==='all'?state.books:[])],files=[...new Map(selected.map(f=>[f.id,f])).values()];
    const manifest={format:'blessroom.backup',version:2,scope,createdAt:new Date().toISOString(),lessons,homework:state.homework,fileEntries:files.map((f,i)=>({id:f.id,path:`files/${i}`})),...(scope==='all'?{books:state.books,grades:state.grades||[],librarySubjects:state.librarySubjects,settings:{notifications:state.notifications,reminders:state.reminders,theme:themes.resolve(state.theme).id,layout}}:{})};
    const entries={'manifest.json':zip.strToU8(JSON.stringify(manifest))};let size=0;
    for(const f of manifest.fileEntries){const bytes=await readFile(f.id);size+=bytes.length;if(size>512*1024*1024)throw new Error('Размер вложений превышает 512 МБ.');entries[f.path]=bytes;}
    return new Promise((resolve,reject)=>zip.zip(entries,{level:1},(error,bytes)=>error?reject(error):resolve(bytes)));
  }
  function open(bytes){let expanded=0;const archive=zip.unzipSync(bytes,{filter:f=>{expanded+=f.originalSize;if(expanded>512*1024*1024)throw new Error('Размер резервной копии превышает 512 МБ.');return true;}});if(!archive['manifest.json']||archive['manifest.json'].length>8*1024*1024)throw new Error('В архиве отсутствует описание копии.');const manifest=validateManifest(JSON.parse(zip.strFromU8(archive['manifest.json'])),archive);return {manifest,archive};}
  const api={create,open,validateManifest};if(typeof module!=='undefined')module.exports=api;else root.StudyBackup=api;
})(typeof window==='undefined'?globalThis:window);
