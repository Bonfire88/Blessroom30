(() => {
  'use strict';
  function confirm(message){return new Promise(resolve=>{const panel=document.createElement('dialog');panel.className='compact-dialog preview-confirm';const text=document.createElement('p');text.textContent=message;const actions=document.createElement('div');actions.className='confirm-actions';for(const [label,value] of [['Отмена',false],['Подтвердить',true]]){const b=document.createElement('button');b.type='button';b.className='study-button';b.textContent=label;b.onclick=()=>panel.close(String(value));actions.append(b);}panel.append(text,actions);document.body.append(panel);panel.addEventListener('close',()=>{const yes=panel.returnValue==='true';panel.remove();resolve(yes);},{once:true});panel.showModal();});}
  const $=id=>document.getElementById(id), native=window.ritmNative;
  let state={homework:[],books:[],grades:[],notifications:false}, pending=[],editing=null,db;
  const temporaryFiles=new Map();
  const uid=()=>crypto.randomUUID(), dateLabel=d=>new Date(d).toLocaleString('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
  try {Object.assign(state,JSON.parse(native?.getStudy?.()||localStorage.getItem('blessroom.study.v1')||'{}'));}catch{}
  state.reminders=StudyRules.reminderSettings(state.reminders);
  state.grades=StudyRules.readGrades(state.grades);
  delete state.theme;
  const gridThemes=[['default','Прежняя',null],['ral1013','Жемчужно-белый','#E9E5CE'],['ral1014','Слоновая кость','#DED09F'],['ral1015','Светлая слоновая кость','#EADEBD'],['ral9018','Папирусно-белый','#CFD3CD']];
  function applyGridTheme(){if(!gridThemes.some(t=>t[0]===state.gridTheme))state.gridTheme='default';document.documentElement.dataset.gridTheme=state.gridTheme;}
  if(state.paletteVersion!==21){state.gridTheme='ral1013';state.paletteVersion=21;}
  applyGridTheme();
  let restoring=false;
  function lessons(){return Schedule.read(native?native.getSchedule():localStorage.getItem('ritm.schedule.v1'));}
  function subjects(){return [...new Set([...lessons().map(l=>l.name),...state.books.map(b=>b.subject),...state.grades.map(g=>g.subject)])].sort((a,b)=>a.localeCompare(b,'ru'));}
  function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
  function button(text,fn){const b=el('button',text,'study-button');b.type='button';b.onclick=()=>Promise.resolve().then(fn).catch(report);return b;}
  function report(e){const message=e?.message||String(e);$('study-status').textContent=message;const status=document.querySelector('.compact-dialog[open] .compact-status');if(status)status.textContent=message;}
  const callbacks=new Map();
  window.blessroomReply=(id,value,error)=>{const c=callbacks.get(id);if(!c)return;callbacks.delete(id);error?c.reject(new Error(error)):c.resolve(value);};
  function request(action,data={}){return new Promise((resolve,reject)=>{const id=uid();callbacks.set(id,{resolve,reject});window.webkit.messageHandlers.study.postMessage({id,action,...data});});}
  async function save(){applyGridTheme();const value=JSON.stringify(state);if(native?.saveStudy)native.saveStudy(value);else localStorage.setItem('blessroom.study.v1',value);document.dispatchEvent(new Event('blessroom-study-changed'));await syncNotifications().catch(report);}
  let notificationQueue=Promise.resolve();
  function syncNotifications(){if(!native)return Promise.resolve();const data={enabled:state.notifications,requests:state.notifications?StudyRules.notificationPlan(state.homework,lessons(),state.reminders):[]};const result=notificationQueue.catch(()=>{}).then(()=>request('notifications',data));notificationQueue=result;return result;}
  async function database(){if(db)return db;db=await new Promise((resolve,reject)=>{const r=indexedDB.open('blessroom-files',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});return db;}
  async function stored(mode,id,value){const d=await database();return new Promise((resolve,reject)=>{const tx=d.transaction('files',mode==='get'?'readonly':'readwrite'),s=tx.objectStore('files');const r=mode==='get'?s.get(id):mode==='delete'?s.delete(id):s.put(value,id);tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);});}
  async function choose(kind){const files=await pickFiles(kind);for(const f of files)temporaryFiles.set(f.id,f);return files;}
  async function pickFiles(kind){
    if(native)return request('choose',{kind});
    return new Promise(resolve=>{const input=el('input');input.type='file';input.multiple=kind!=='schedule';input.accept=kind==='book'?'.pdf,.epub,.fb2,.doc,.docx':kind==='schedule'?'.json,.zip':kind==='photo'?'image/*':'';input.hidden=true;document.body.append(input);input.oncancel=()=>{input.remove();resolve([]);};input.onchange=async()=>{try{const files=[];for(const f of input.files){const id=uid();await stored('put',id,f);files.push({id,name:f.name,type:f.type});}resolve(files);}catch(e){report(e);resolve([]);}finally{input.remove();}};input.click();});
  }
  async function getFile(file){if(native){const data=await request('read',{fileId:file.id});const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));return new Blob([bytes]);}const blob=await stored('get',file.id);if(!blob)throw new Error('Файл не найден.');return blob;}
  async function removeFile(file){if(native)await request('remove',{fileId:file.id});else await stored('delete',file.id);}
  function openPanel(title,mode='standard'){$('study-panel').dataset.mode=mode;$('study-add-subject').hidden=true;$('study-title').textContent=title;$('study-body').replaceChildren();$('study-status').textContent='';$('study-panel').showModal();document.dispatchEvent(new CustomEvent('blessroom-motion',{detail:true}));}
  $('study-panel').addEventListener('close',()=>{document.dispatchEvent(new CustomEvent('blessroom-motion',{detail:false}));const saved=new Set([...state.books,...state.homework.flatMap(h=>h.files)].map(f=>f.id));for(const [id,file] of temporaryFiles){if(!saved.has(id))removeFile(file).catch(report);}temporaryFiles.clear();});
  $('study-close').onclick=()=>$('study-panel').close();
  let hwMode='subject',hwSubject='',hwDate=Schedule.dateKey(new Date()),hwArchive=false;
  const thumbnailURLs=new Set();
  $('study-panel').addEventListener('close',()=>{for(const url of thumbnailURLs)URL.revokeObjectURL(url);thumbnailURLs.clear();});
  function resetPanel(title,mode='standard'){$('study-panel').dataset.mode=mode;for(const url of thumbnailURLs)URL.revokeObjectURL(url);thumbnailURLs.clear();if(!$('study-panel').open)openPanel(title,mode);else{$('study-title').textContent=title;$('study-body').replaceChildren();$('study-add-subject').hidden=true;$('study-status').textContent='';}}
  function imageFile(f){return f.type?.startsWith('image/')||/\.(jpe?g|png|gif|webp|heic|heif)$/i.test(f.name)||f.photo;}
  async function thumbnail(file,img){try{let blob;if(native){const data=await request('thumbnail',{fileId:file.id});img.src='data:image/jpeg;base64,'+data;return;}blob=await getFile(file);const url=URL.createObjectURL(blob);thumbnailURLs.add(url);if(img.isConnected)img.src=url;else{URL.revokeObjectURL(url);thumbnailURLs.delete(url);}}catch{img.alt='Фото';}}
  function fileButton(f){const b=button('',()=>openFile(f));b.classList.add('attachment-button');if(imageFile(f)){const img=el('img');img.alt='Предпросмотр фото';img.width=56;img.height=56;b.append(img);queueMicrotask(()=>thumbnail(f,img));}b.append(el('span',f.name));return b;}
  function attachmentList(){const box=$('hw-files');box.replaceChildren();for(const f of pending){const row=el('div',undefined,'study-row');row.append(fileButton(f),iconButton('trash',`Убрать ${f.name}`,()=>{pending=pending.filter(x=>x.id!==f.id);attachmentList();}));box.append(row);}}
  function homeworkForm(item,subjectName){
    resetPanel(item?'Изменить ДЗ':'Задать ДЗ');editing=item?.id||null;pending=[...(item?.files||[])];const box=el('section');box.id='hw-form';$('study-body').append(box);
    const name=item?.subject||subjectName;const next=StudyRules.nextLesson(lessons(),name);box.append(el('h3',name));
    const due=el('p',item?`К ${dateLabel(item.date)}`:next?`К ${dateLabel(next.date)}`:'Следующий урок не найден.','study-muted');due.id='hw-due';
    const text=el('textarea');text.id='hw-text';text.placeholder='Что задано?';text.setAttribute('aria-label','Суть домашнего задания');text.rows=4;text.value=item?.text||'';
    const actions=el('div',undefined,'study-row');for(const [label,kind] of [['Фото','photo'],['Файлы','attachment']])actions.append(button(label,async()=>{const files=await choose(kind);if(kind==='photo')for(const f of files)f.photo=true;pending.push(...files);attachmentList();}));
    actions.append(button('Вставить текст',async()=>{try{const t=native?await request('paste'):await navigator.clipboard.readText();text.setRangeText(t,text.selectionStart,text.selectionEnd,'end');}catch{report(new Error('Нажми и удерживай поле текста, затем «Вставить».'));text.focus();}}));
    const files=el('div');files.id='hw-files';const submit=button(item?'Сохранить изменения':'Задать на следующий урок',async()=>{
      const target=item?{lessonId:item.lessonId,date:item.date}:StudyRules.nextLesson(lessons(),name);
      if(!target)throw new Error('Добавь урок в расписание.');if(!text.value.trim()&&!pending.length)throw new Error('Напиши задание или добавь вложение.');
      const record={id:editing||uid(),subject:name,text:text.value.trim(),files:[...pending],...target,done:item?.done||false};
      const previous=state.homework;state.homework=[record,...previous.filter(h=>h.id!==record.id)];try{await save();}catch(e){state.homework=previous;throw e;}
      for(const f of (item?.files||[]).filter(f=>!pending.some(p=>p.id===f.id)))await removeFile(f);
      hwSubject=name;hwArchive=false;if(!item)hwMode='subject';showHomework();
    });box.append(due,text,actions,files,submit);attachmentList();
  }
  document.addEventListener('blessroom-add-homework',event=>homeworkForm(null,event.detail.subject));
  document.addEventListener('blessroom-view-homework',event=>{hwMode='date';hwDate=event.detail.date;showHomework();const card=$('study-body').querySelector(`[data-homework-id="${CSS.escape(event.detail.ids[0])}"]`);card?.scrollIntoView({block:'nearest'});});
  function showHomework(){
    resetPanel('Домашние задания','homework');const body=$('study-body'),modes=el('div',undefined,'homework-modes');
    for(const [value,label] of [['subject','По предметам'],['date','По датам']]){const b=button(label,()=>{hwMode=value;hwArchive=false;showHomework();});b.setAttribute('aria-pressed',String(hwMode===value));modes.append(b);}body.append(modes);
    if(hwMode==='subject'){
      const select=el('select');select.setAttribute('aria-label','Предмет домашнего задания');const names=[...new Set([...subjects(),...state.homework.map(h=>h.subject)])];if(!names.includes(hwSubject))hwSubject=names[0]||'';
      for(const name of names){const option=el('option',name);option.value=name;select.append(option);}select.value=hwSubject;select.onchange=()=>{hwSubject=select.value;hwArchive=false;showHomework();};const filter=el('div',undefined,'homework-filter'),archive=button(hwArchive?'Назад':'архив',()=>{hwArchive=!hwArchive;showHomework();});archive.classList.add('archive-button');filter.append(select,archive);body.append(filter);
    }else{
      const row=el('div',undefined,'homework-date'),input=el('input');input.type='date';input.value=hwDate;input.setAttribute('aria-label','Дата домашнего задания');input.onchange=()=>{if(input.value){hwDate=input.value;showHomework();}};
      function shift(days){const d=new Date(hwDate+'T12:00:00');hwDate=Schedule.dateKey(Schedule.shiftDate(d,days));showHomework();}
      row.append(button('‹',()=>shift(-1)),input,button('›',()=>shift(1)));body.append(row);
    }
    const list=el('section',undefined,'homework-list');
    const now=new Date(),items=state.homework.filter(h=>hwMode==='date'?Schedule.dateKey(new Date(h.date))===hwDate:h.subject===hwSubject&&(hwArchive?new Date(h.date)<now:new Date(h.date)>=now)).sort((a,b)=>new Date(a.date)-new Date(b.date));
    for(const h of items){
      const card=el('article',undefined,'study-card'),title=el('div',undefined,'homework-heading'),status=el('span',undefined,`homework-status ${h.done?'done':'pending'}`);card.dataset.homeworkId=h.id;status.setAttribute('role','img');status.setAttribute('aria-label',h.done?'Выполнено':'Не выполнено');
      const extracted=StudyRules.splitLinks(h.text);title.append(status,el('strong',h.subject));card.append(title,el('p',`К ${dateLabel(h.date)}`,'study-muted'),el('p',extracted.text));
      const media=el('div',undefined,'homework-media');for(const f of h.files)media.append(fileButton(f));if(h.files.length)card.append(media);
      if(extracted.links.length){const links=el('div',undefined,'homework-links');for(const link of extracted.links){const a=el('a',link.label);a.href=link.url;a.target='_blank';a.rel='noopener noreferrer';if(native)a.onclick=event=>{event.preventDefault();request('openURL',{url:link.url}).catch(report);};links.append(a);}card.append(links);}
      const row=el('div',undefined,'study-row homework-actions'),done=button('Выполнено',async()=>{h.done=!h.done;await save();showHomework();});done.setAttribute('aria-pressed',String(h.done));
      row.append(done,iconButton('edit',`Изменить ДЗ: ${h.subject}`,()=>homeworkForm(h)),iconButton('trash',`Удалить ДЗ: ${h.subject}`,async()=>{if(!await confirm('Удалить это домашнее задание?'))return;state.homework=state.homework.filter(x=>x.id!==h.id);await save();for(const f of h.files)await removeFile(f);showHomework();}));card.append(row);list.append(card);
    }
    if(!items.length)list.append(el('p',hwMode==='subject'?(hwArchive?'Прошлых заданий нет.':'Предстоящих заданий нет.'):'На эту дату заданий нет.','study-muted'));body.append(list);
  }
  let gradesMode='subject',gradesSubject='',gradesDate=Schedule.dateKey(new Date());
  const dayLabel=date=>new Date(date+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
  function gradeEditor(lesson,date){
    const existing=state.grades.find(g=>g.lessonId===lesson.id&&g.date===date),journalOpen=$('study-panel').open&&$('study-title').textContent==='Журнал оценок';
    const dialog=el('dialog',undefined,'compact-dialog grade-dialog');dialog.setAttribute('aria-label','Оценка за урок');
    const heading=el('div',undefined,'study-heading'),close=button('×',()=>dialog.close());close.setAttribute('aria-label','Закрыть оценку');heading.append(el('h2','Оценка'),close);
    const label=el('p',`${lesson.name}, ${dayLabel(date)}, ${Schedule.time(lesson.start)}`,'study-muted'),form=el('form'),input=el('input');input.type='number';input.id='grade-value';input.min='0';input.max='100';input.step='any';input.inputMode='decimal';input.placeholder='От 0 до 100';input.value=existing?.value||'';input.setAttribute('aria-label','Оценка');input.autocomplete='off';
    const quick=el('div',undefined,'grade-quick');for(const value of ['60','70','80','90','100'])quick.append(button(value,()=>{input.value=value;input.focus();}));
    const commentLabel=el('label','Комментарий','field-label'),comment=el('textarea');comment.id='grade-comment';commentLabel.htmlFor=comment.id;comment.rows=3;comment.maxLength=2000;comment.placeholder='Комментарий к оценке';comment.value=existing?.comment||'';
    const status=el('p',undefined,'compact-status');status.setAttribute('role','alert');
    async function commit(){const score=StudyRules.gradeScore(input.value);if(score===null){status.textContent='Введи оценку от 0 до 100.';input.focus();return;}const value=String(score);const record={id:existing?.id||uid(),lessonId:lesson.id,subject:lesson.name,date,start:lesson.start,value,comment:comment.value.trim()};const next=state.grades.filter(g=>g.lessonId!==lesson.id||g.date!==date);next.push(record);state.grades=StudyRules.readGrades(next,true);await save();dialog.close();if(journalOpen){gradesSubject=lesson.name;showGrades();}}
    const actions=el('div',undefined,'study-row');actions.append(button('Сохранить',commit));if(existing)actions.append(iconButton('trash','Удалить оценку',async()=>{state.grades=state.grades.filter(g=>g.id!==existing.id);await save();dialog.close();if(journalOpen)showGrades();}));
    form.onsubmit=event=>{event.preventDefault();commit().catch(e=>{status.textContent=e.message;});};form.noValidate=true;form.append(input,quick,commentLabel,comment,status,actions);dialog.append(heading,label,form);document.body.append(dialog);dialog.addEventListener('close',()=>{dialog.remove();document.dispatchEvent(new CustomEvent('blessroom-motion',{detail:Boolean(document.querySelector('dialog[open]'))}));},{once:true});dialog.showModal();document.dispatchEvent(new CustomEvent('blessroom-motion',{detail:true}));heading.tabIndex=-1;heading.focus({preventScroll:true});
  }
  document.addEventListener('blessroom-edit-grade',event=>gradeEditor(event.detail.lesson,event.detail.date));
  function showGrades(){
    resetPanel('Журнал оценок','grades');const body=$('study-body'),modes=el('div',undefined,'homework-modes');
    for(const [value,label] of [['subject','По предметам'],['date','По датам']]){const b=button(label,()=>{gradesMode=value;showGrades();});b.setAttribute('aria-pressed',String(gradesMode===value));modes.append(b);}body.append(modes);
    if(gradesMode==='subject'){const select=el('select');select.setAttribute('aria-label','Предмет журнала');const names=subjects();if(!names.includes(gradesSubject))gradesSubject=names[0]||'';for(const name of names){const option=el('option',name);option.value=name;select.append(option);}select.value=gradesSubject;select.onchange=()=>{gradesSubject=select.value;showGrades();};body.append(select);}
    else{const row=el('div',undefined,'homework-date'),input=el('input');input.type='date';input.value=gradesDate;input.setAttribute('aria-label','Дата журнала');input.onchange=()=>{if(input.value){gradesDate=input.value;showGrades();}};const shift=days=>{gradesDate=Schedule.dateKey(Schedule.shiftDate(new Date(gradesDate+'T12:00:00'),days));showGrades();};row.append(button('‹',()=>shift(-1)),input,button('›',()=>shift(1)));body.append(row);}
    const records=state.grades.filter(g=>gradesMode==='subject'?g.subject===gradesSubject:g.date===gradesDate).sort((a,b)=>b.date.localeCompare(a.date)||a.start-b.start);let previousDate='';
    for(const record of records){if(record.date!==previousDate){body.append(el('h3',dayLabel(record.date),'grade-date-heading'));previousDate=record.date;}const row=el('article',undefined,'study-card journal-row'),details=el('div',undefined,'journal-details');details.append(el('strong',record.subject),el('span',Schedule.time(record.start),'study-muted'));if(record.comment)details.append(el('p',record.comment,'grade-comment'));const grade=el('span',record.value,'journal-grade');grade.dataset.gradeBand=StudyRules.gradeBand(record.value);row.append(grade,details,iconButton('edit',`Изменить оценку: ${record.subject}`,()=>gradeEditor({id:record.lessonId,name:record.subject,start:record.start},record.date)),iconButton('trash',`Удалить оценку: ${record.subject}`,async()=>{if(!await confirm('Удалить эту оценку?'))return;state.grades=state.grades.filter(g=>g.id!==record.id);await save();showGrades();}));body.append(row);}
    if(!records.length)body.append(el('p','Оценок пока нет.','study-muted'));
  }
  $('open-grades').onclick=showGrades;
  if(!Array.isArray(state.librarySubjects))state.librarySubjects=[...new Set(state.books.map(b=>b.subject))];
  function addLibrarySubject(){resetPanel('Добавить предмет');const available=subjects().filter(name=>!state.librarySubjects.includes(name));if(!available.length)$('study-body').append(el('p','Все предметы добавлены. Новые предметы появятся после добавления уроков в расписание.','study-muted'));for(const name of available)$('study-body').append(button(name,async()=>{state.librarySubjects.push(name);await save();showBooks();}));}
  $('study-add-subject').onclick=addLibrarySubject;
  function showBooks(){
    resetPanel('Учебники','library');
    const body=$('study-body');$('study-add-subject').hidden=false;
    if(!state.librarySubjects.length)body.append(el('p','Нажми + рядом с заголовком, чтобы добавить предмет.'));
    for(const name of state.librarySubjects){
      const books=state.books.filter(b=>b.subject===name),section=el('section',undefined,'study-card library-subject'),heading=el('div',undefined,'library-heading');
      const upload=iconButton('plus',`Добавить учебник: ${name}`,async()=>{const files=await choose('book');const accepted=[];let invalid=false;for(const f of files){if(!/\.(pdf|epub|fb2|doc|docx)$/i.test(f.name)){await removeFile(f);invalid=true;}else accepted.push({...f,subject:name});}state.books.push(...accepted);await save();showBooks();if(invalid)report(new Error('Этот файл не удалось добавить как учебник.'));});
      heading.append(el('h3',name));section.append(heading);
      for(const [index,b] of books.entries()){const row=el('div',undefined,'book-row');row.append(button(b.name,()=>openFile(b,true)),iconButton('trash',`Удалить ${b.name}`,async()=>{if(!await confirm(`Удалить «${b.name}»?`))return;state.books=state.books.filter(x=>x.id!==b.id);await save();await removeFile(b);showBooks();}));row.append(index===books.length-1?upload:el('span'));section.append(row);}
      if(!books.length){const row=el('div',undefined,'book-row empty-books');row.append(el('span','Учебников пока нет','study-muted'),iconButton('trash',`Убрать предмет: ${name}`,async()=>{state.librarySubjects=state.librarySubjects.filter(subject=>subject!==name);await save();showBooks();}),upload);section.append(row);}
      body.append(section);
    }
  }
  function iconButton(icon,label,fn){const b=button('',fn);b.classList.add('icon-button');b.setAttribute('aria-label',label);b.title=label;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',icon==='edit'?'M15 4l5 5M4 20l5-1L21 7a2 2 0 0 0-5-5L4 14z':icon==='trash'?'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7':'M12 5v14M5 12h14');svg.append(path);b.append(svg);return b;}
  async function showSettings(){
    resetPanel('Настройки','settings');const body=$('study-body'),label=el('label',undefined,'study-card notification-setting'),toggle=el('input');toggle.type='checkbox';toggle.checked=state.notifications;toggle.id='reminder-master';label.append(toggle,document.createTextNode('Напоминать о домашнем задании'));body.append(label);
    const options=el('fieldset',undefined,'reminder-options');options.disabled=!state.notifications;
    function preference(key,labelText){const label=el('label',undefined,'notification-setting'),input=el('input');input.type='checkbox';input.checked=state.reminders[key];input.id='reminder-'+key;label.append(input,document.createTextNode(labelText));options.append(label);return input;}
    function values(key,unitKey,checkbox){const row=el('div',undefined,'reminder-values'),number=el('input'),unit=el('select');number.type='number';number.min='1';number.max=key==='leadValue'?'30':'168';number.step='1';number.value=state.reminders[key];number.setAttribute('aria-label',key==='leadValue'?'За сколько до урока':'Интервал напоминаний');
      for(const [value,text] of [['hour','час'],['day',key==='leadValue'?'суток':'каждые сутки']]){const o=el('option',text);o.value=value;unit.append(o);}unit.value=state.reminders[unitKey];unit.setAttribute('aria-label',key==='leadValue'?'Единица времени до урока':'Единица интервала');row.append(number,unit);options.append(row);
      const update=()=>{number.disabled=unit.disabled=!checkbox.checked;};update();checkbox.onchange=async()=>{state.reminders[checkbox.id.slice(9)]=checkbox.checked;update();await save();};
      const changed=async()=>{state.reminders[key]=Number(number.value);state.reminders[unitKey]=unit.value;state.reminders=StudyRules.reminderSettings(state.reminders);number.value=state.reminders[key];await save();};number.onchange=()=>changed().catch(report);unit.onchange=()=>changed().catch(report);
    }
    const lead=preference('leadEnabled','Начинать заранее');values('leadValue','leadUnit',lead);
    const repeat=preference('repeatEnabled','Повторять напоминания');values('repeatValue','repeatUnit',repeat);
    const quiet=preference('quietLessons','Не присылать напоминания во время занятий');quiet.onchange=()=>{state.reminders.quietLessons=quiet.checked;save().catch(report);};
    const messageLabel=el('label','Текст уведомления','field-label'),message=el('textarea');message.id='reminder-message';messageLabel.htmlFor=message.id;message.rows=3;message.maxLength=1000;message.placeholder='Свой текст напоминания';message.value=state.reminders.customText;message.onchange=()=>{state.reminders.customText=message.value;save().catch(report);};options.append(messageLabel,message);body.append(options);
    toggle.onchange=async()=>{try{if(toggle.checked){if(!native)throw new Error('Напоминания доступны в iOS-приложении.');if(!await request('authorize'))throw new Error('Разреши уведомления в настройках iPhone → Blessroom.');}state.notifications=toggle.checked;await save();options.disabled=!state.notifications;}catch(e){toggle.checked=state.notifications;report(e);}};
    const themes=el('section',undefined,'grid-theme-settings');themes.append(el('h3','Цвет сетки расписания'));const choices=el('div',undefined,'grid-theme-choices');
    for(const [value,name,color] of gridThemes){const choice=button('',async()=>{state.gridTheme=value;await save();for(const b of choices.children)b.setAttribute('aria-pressed',String(b.dataset.theme===value));});choice.dataset.theme=value;choice.setAttribute('aria-pressed',String(state.gridTheme===value));const swatch=el('span',undefined,'grid-theme-swatch');swatch.style.background=color||'#30231a';choice.append(swatch,el('span',name));choices.append(choice);}themes.append(choices);body.append(themes);
    const transfer=el('div',undefined,'settings-transfer');transfer.append(button('Импорт',importBackup),button('Экспорт',showExport));body.append(transfer);
  }
  function bytesToBase64(bytes){let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary);}
  async function deliverFile(filename,bytes,type){
    if(native){await request('exportFile',{filename,base64:bytesToBase64(bytes)});return;}
    const url=URL.createObjectURL(new Blob([bytes],{type})),link=el('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  let exportDialog=null;
  function showExport(){if(exportDialog?.open)return;exportDialog=el('dialog',undefined,'compact-dialog');exportDialog.setAttribute('aria-label','Выбор экспорта');const heading=el('div',undefined,'study-heading');heading.append(el('h2','Экспорт'),button('×',()=>exportDialog.close()));const options=el('div',undefined,'export-options');for(const [scope,label] of [['schedule','Экспорт расписания'],['homework','Экспорт расписания и ДЗ'],['all','Экспорт всего (в том числе настройки)']])options.append(button(label,async()=>{await exportBackup(scope);exportDialog.close();}));const status=el('p',undefined,'compact-status');status.setAttribute('role','status');exportDialog.append(heading,status,options);document.body.append(exportDialog);exportDialog.addEventListener('close',()=>exportDialog.remove(),{once:true});exportDialog.showModal();}
  async function exportBackup(scope){
    report({message:'Подготовка экспорта…'});const date=Schedule.dateKey(new Date());
    if(scope==='schedule'){const json=Schedule.exportSchedule(lessons()).json;await deliverFile(`Blessroom-${date}.json`,new TextEncoder().encode(json),'application/json');}
    else{const layout=native?.getLayout?.()||localStorage.getItem('blessroom.layout.v1')||'time-first',bytes=await StudyBackup.create(scope,lessons(),state,layout,async id=>new Uint8Array(await(await getFile({id})).arrayBuffer()));await deliverFile(`Blessroom-${date}-${scope}.zip`,bytes,'application/zip');}
    report({message:'Экспорт готов.'});
  }
  async function importBackup(){
    const selected=await choose('schedule');if(!selected.length)return;
    const created=[];let committed=false;
    try{
      const blob=await getFile(selected[0]),bytes=new Uint8Array(await blob.arrayBuffer());
      if(bytes[0]!==80||bytes[1]!==75){const imported=StudyRules.importSchedule(new TextDecoder().decode(bytes));if(!await confirm(`Заменить расписание? В файле ${imported.length} занятий. ДЗ и учебники сохранятся.`))return;document.dispatchEvent(new CustomEvent('blessroom-import-schedule',{detail:imported}));report({message:'Расписание импортировано.'});return;}
      const {manifest:m,archive}=StudyBackup.open(bytes);if(!await confirm(m.scope==='all'?'Заменить расписание, ДЗ, библиотеку и настройки данными из копии?':'Заменить расписание и ДЗ данными из копии? Учебники и настройки сохранятся.'))return;
      report({message:'Восстановление…'});const metadata=new Map([...m.homework.flatMap(h=>h.files),...m.books].map(f=>[f.id,f])),ids=new Map();
      for(const entry of m.fileEntries){const original=metadata.get(entry.id);if(!original)continue;const content=archive[entry.path];let record;if(native)record=await request('write',{name:original.name,base64:bytesToBase64(content)});else{record={id:uid(),name:original.name};await stored('put',record.id,new Blob([content],{type:original.type||'application/octet-stream'}));}created.push(record);ids.set(entry.id,record.id);}
      const remap=f=>({...f,id:ids.get(f.id)}),homework=m.homework.map(h=>({...h,files:h.files.map(remap)}));
      const previous=state;const next=m.scope==='all'?{homework,books:m.books.map(remap),grades:m.grades,librarySubjects:m.librarySubjects,notifications:m.settings.notifications,reminders:m.settings.reminders,gridTheme:m.settings.gridTheme}:{...state,homework};
      const json=JSON.stringify(next);if(native?.saveStudy)native.saveStudy(json);else localStorage.setItem('blessroom.study.v1',json);state=next;applyGridTheme();
      restoring=true;try{document.dispatchEvent(new CustomEvent('blessroom-import-schedule',{detail:m.lessons}));}finally{restoring=false;}committed=true;
      if(m.scope==='all'){if(native?.saveLayout)native.saveLayout(m.settings.layout);else localStorage.setItem('blessroom.layout.v1',m.settings.layout);if(state.notifications&&native)await request('authorize');}
      await syncNotifications().catch(report);
      const old=[...previous.homework.flatMap(h=>h.files),...(m.scope==='all'?previous.books:[])];const keep=new Set([...state.homework.flatMap(h=>h.files),...state.books].map(f=>f.id));for(const f of old)if(!keep.has(f.id))await removeFile(f).catch(()=>{});
      showSettings();report({message:'Резервная копия восстановлена.'});
    }finally{if(!committed)for(const f of created)await removeFile(f).catch(()=>{});for(const f of selected){await removeFile(f);temporaryFiles.delete(f.id);}}
  }
  $('open-homework').onclick=showHomework;$('open-books').onclick=showBooks;$('open-settings').onclick=()=>showSettings().catch(report);
  // Reschedule future due dates after edits to the weekly timetable.
  document.addEventListener('blessroom-schedule-changed',async()=>{if(restoring)return;const schedule=lessons();for(const h of state.homework){if(h.done||new Date(h.date)<=new Date())continue;const l=schedule.find(l=>l.id===h.lessonId);if(!l)continue;const d=new Date(h.date);d.setDate(d.getDate()+l.day-Schedule.weekday(d));d.setHours(Math.floor(l.start/60),l.start%60,0,0);h.date=d.toISOString();h.subject=l.name;}try{await save();}catch(e){report(e);}});
  if(native)syncNotifications().catch(report);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&native)syncNotifications().catch(report);});

  let readerURLs=[],readerCleanup=()=>{};
  $('reader-close').onclick=()=>$('book-reader').close();
  $('book-reader').addEventListener('close',()=>{readerCleanup();readerCleanup=()=>{};for(const u of readerURLs)URL.revokeObjectURL(u);readerURLs=[];$('reader-content').replaceChildren();});
  async function openFile(file,book=false){
    const ext=file.name.split('.').pop().toLowerCase();
    if(native&& !['epub','fb2'].includes(ext)){await request('open',{fileId:file.id,name:file.name});return;}
    if(ext==='doc'&&!native)throw new Error('Формат DOC открывается в iOS-приложении. В браузере используй DOCX.');
    const blob=await getFile(file);if(!['epub','fb2','docx'].includes(ext)){const url=URL.createObjectURL(blob);readerURLs.push(url);$('book-reader').showModal();$('reader-title').textContent=file.name;const frame=el('iframe');frame.title=file.name;frame.src=url;$('reader-content').append(frame);$('reader-controls').hidden=true;$('reader-pagination').hidden=true;return;}
    await readBook(blob,file);
  }
  async function readBook(blob,file){
    const pages=[],assets=new Map();const parser=new DOMParser();
    function xml(text){const d=parser.parseFromString(text,'application/xml');if(d.querySelector('parsererror'))throw new Error('Не удалось прочитать структуру книги.');return d;}
    const tags=(d,name)=>Array.from(d.getElementsByTagNameNS('*',name));
    if(/\.docx$/i.test(file.name)){
      let expanded=0;const archive=fflate.unzipSync(new Uint8Array(await blob.arrayBuffer()),{filter:f=>{expanded+=f.originalSize;if(expanded>180*1024*1024)throw new Error('Документ слишком большой.');return true;}});
      if(!archive['word/document.xml'])throw new Error('Не удалось прочитать Word-документ.');
      const doc=xml(fflate.strFromU8(archive['word/document.xml'])),relations=new Map();
      if(archive['word/_rels/document.xml.rels'])for(const rel of tags(xml(fflate.strFromU8(archive['word/_rels/document.xml.rels'])),'Relationship')){const path=new URL(rel.getAttribute('Target'),'https://book.invalid/word/').pathname.slice(1);if(!archive[path])continue;const ext=path.split('.').pop().toLowerCase();if(!['png','jpg','jpeg','gif','webp'].includes(ext))continue;const u=URL.createObjectURL(new Blob([archive[path]],{type:`image/${ext==='jpg'?'jpeg':ext}`}));readerURLs.push(u);relations.set(rel.getAttribute('Id'),u);}
      const content=el('div');for(const paragraph of tags(doc,'p')){const p=el('p');for(const node of paragraph.getElementsByTagName('*')){if(node.localName==='t')p.append(document.createTextNode(node.textContent));else if(node.localName==='br')p.append(el('br'));else if(node.localName==='tab')p.append(document.createTextNode('    '));else if(node.localName==='blip'){const ref=node.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','embed'),src=relations.get(ref);if(src){const img=el('img');img.src=src;p.append(img);}}}content.append(p);}pages.push(content.innerHTML);
    }else if(/\.epub$/i.test(file.name)){
      let expanded=0;
      const archive=fflate.unzipSync(new Uint8Array(await blob.arrayBuffer()),{filter:f=>{expanded+=f.originalSize;if(expanded>180*1024*1024)throw new Error('Распакованная книга слишком большая (более 180 МБ).');return true;}});
      const decode=p=>{if(!archive[p])throw new Error('В книге отсутствует '+p);return fflate.strFromU8(archive[p]);};
      const container=xml(decode('META-INF/container.xml')),root=tags(container,'rootfile')[0]?.getAttribute('full-path');if(!root)throw new Error('Некорректный EPUB.');
      const opf=xml(decode(root)),base=root.slice(0,root.lastIndexOf('/')+1),manifest=new Map();
      const resolvePath=(base,relative)=>decodeURIComponent(new URL(relative,'https://book.invalid/'+base).pathname.slice(1));
      for(const item of tags(opf,'item')){const path=resolvePath(base,item.getAttribute('href'));manifest.set(item.getAttribute('id'),{path,type:item.getAttribute('media-type')});}
      for(const item of manifest.values()){if(!archive[item.path]||!/^image\/(png|jpeg|gif|webp)$/.test(item.type))continue;const u=URL.createObjectURL(new Blob([archive[item.path]],{type:item.type}));readerURLs.push(u);assets.set(item.path,u);}
      for(const ref of tags(opf,'itemref')){const item=manifest.get(ref.getAttribute('idref'));if(!item)continue;const doc=parser.parseFromString(decode(item.path),'text/html');const dir=item.path.slice(0,item.path.lastIndexOf('/')+1);for(const img of doc.querySelectorAll('img')){const src=assets.get(resolvePath(dir,img.getAttribute('src')||''));if(src)img.setAttribute('src',src);else img.remove();}pages.push(doc.body.innerHTML);}
    }else{
      const bytes=new Uint8Array(await blob.arrayBuffer()),header=new TextDecoder().decode(bytes.slice(0,200)),encoding=header.match(/encoding=["']([^"']+)/i)?.[1]||'utf-8';
      const doc=xml(new TextDecoder(encoding).decode(bytes));for(const binary of tags(doc,'binary')){try{if(!/^image\/(png|jpeg|gif|webp)$/.test(binary.getAttribute('content-type')))continue;const bytes=Uint8Array.from(atob(binary.textContent.replace(/\s/g,'')),c=>c.charCodeAt(0));const u=URL.createObjectURL(new Blob([bytes],{type:binary.getAttribute('content-type')}));readerURLs.push(u);assets.set(binary.getAttribute('id'),u);}catch{}}
      const convert=node=>{if(node.nodeType===3)return document.createTextNode(node.textContent);const name=node.localName;const out=el(({p:'p',title:'h2',subtitle:'h3',emphasis:'em',strong:'strong',poem:'blockquote','empty-line':'br',image:'img'})[name]||'div');if(name==='image'){const href=node.getAttributeNS('http://www.w3.org/1999/xlink','href')||node.getAttribute('href')||'';if(assets.has(href.slice(1)))out.src=assets.get(href.slice(1));}else for(const child of node.childNodes)out.append(convert(child));return out;};
      for(const body of tags(doc,'body').filter(b=>!b.getAttribute('name'))){const sections=Array.from(body.children).filter(s=>s.localName==='section');for(const section of sections.length?sections:[body])pages.push(convert(section).outerHTML);}
    }
    if(!pages.length)throw new Error('В книге нет доступных глав. Книги с DRM не поддерживаются.');
    // Books are untrusted content: no scripts, network resources, forms or navigation.
    const clean=html=>{const doc=parser.parseFromString(html,'text/html');doc.querySelectorAll('script,style,link,iframe,object,embed,form,svg,math,meta,base,audio,video,source').forEach(n=>n.remove());for(const n of doc.body.querySelectorAll('*'))for(const a of [...n.attributes])if(!(n.tagName==='IMG'&&a.name==='src'&&readerURLs.includes(a.value)))n.removeAttribute(a.name);return doc.body.innerHTML;};
    const reader=$('book-reader'),content=$('reader-content');content.replaceChildren();$('reader-controls').hidden=false;$('reader-pagination').hidden=false;$('reader-title').textContent=file.name;reader.showModal();
    const frame=el('iframe');frame.title=file.name;frame.setAttribute('sandbox','allow-same-origin');content.append(frame);
    let page=file.position?.bookPage??file.position?.page??0,font=file.font||18,total=0,ratio=null;
    const html=pages.map(p=>`<section class="reader-chapter">${clean(p)}</section>`).join('');
    function progress(){file.position={bookPage:page};file.font=font;const value=JSON.stringify(state);try{if(native?.saveStudy)native.saveStudy(value);else localStorage.setItem('blessroom.study.v1',value);}catch(e){report(e);}}
    function position(){const d=frame.contentDocument,w=frame.clientWidth;const count=Math.max(1,Math.ceil((d.documentElement.scrollWidth-2)/w));if(count!==total){total=count;const marks=$('reader-marks');marks.replaceChildren();for(const mark of StudyRules.pageMarks(total)){const tick=el('span',String(mark.page));tick.style.left=`${total===1?100:(mark.page-1)/(total-1)*100}%`;marks.append(tick);}}if(ratio!==null){page=Math.round(ratio*(total-1));ratio=null;}page=Math.max(0,Math.min(page,total-1));d.documentElement.scrollLeft=page*w;d.body.scrollLeft=page*w;$('reader-progress').textContent=`${page+1} / ${total}`;const seek=$('reader-seek');seek.max=total;seek.value=page+1;seek.setAttribute('aria-valuetext',`Страница ${page+1} из ${total}`);seek.style.setProperty('--seek-progress',`${total===1?0:page/(total-1)*100}%`);progress();}
    function load(){frame.onload=()=>{requestAnimationFrame(position);for(const img of frame.contentDocument.images)img.onload=()=>position();};frame.srcdoc=`<!doctype html><html><head><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src blob:; style-src 'unsafe-inline'"><style>html{height:100%;overflow:hidden;background:#f4e9d3;color:#29231c}*{box-sizing:border-box}body{margin:0;padding:20px;height:100%;column-width:${Math.max(100,frame.clientWidth-40)}px;column-gap:40px;column-fill:auto;font:${font}px/1.6 Georgia,serif;overflow-wrap:break-word}img{max-width:100%;max-height:75vh;object-fit:contain}p{margin:.5em 0}h2,h3{break-after:avoid}.reader-chapter+.reader-chapter{break-before:column}</style></head><body>${html}</body></html>`;}
    $('reader-prev').onclick=()=>{page--;position();};
    $('reader-next').onclick=()=>{page++;position();};
    $('reader-seek').oninput=()=>{page=Number($('reader-seek').value)-1;position();};
    let x,pinch=null;
    frame.addEventListener('load',()=>{const d=frame.contentDocument;
      const distance=e=>Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
      d.addEventListener('touchstart',e=>{if(e.touches.length===2){pinch={distance:distance(e),font};x=null;}else if(!pinch)x=e.touches[0].clientX;},{passive:true});
      d.addEventListener('touchmove',e=>{if(!pinch||e.touches.length!==2)return;e.preventDefault();font=Math.max(12,Math.min(36,pinch.font*distance(e)/Math.max(1,pinch.distance)));d.body.style.fontSize=font+'px';},{passive:false});
      d.addEventListener('touchend',e=>{if(pinch){if(e.touches.length===0){ratio=total<=1?0:page/(total-1);pinch=null;position();}return;}if(x==null)return;const dx=e.changedTouches[0].clientX-x;if(Math.abs(dx)>30)$(dx<0?'reader-next':'reader-prev').click();x=null;},{passive:true});
    });
    const resize=()=>{ratio=total<=1?0:page/(total-1);load();};window.addEventListener('resize',resize);readerCleanup=()=>window.removeEventListener('resize',resize);load();
  }
})();
