(() => {
  'use strict';
  const $=id=>document.getElementById(id), native=window.ritmNative;
  let state={homework:[],books:[],notifications:false}, pending=[],editing=null,db;
  const temporaryFiles=new Map();
  const uid=()=>crypto.randomUUID(), dateLabel=d=>new Date(d).toLocaleString('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'});
  try {Object.assign(state,JSON.parse(native?.getStudy?.()||localStorage.getItem('blessroom.study.v1')||'{}'));}catch{}
  function lessons(){return Schedule.read(native?native.getSchedule():localStorage.getItem('ritm.schedule.v1'));}
  function subjects(){return [...new Set([...lessons().map(l=>l.name),...state.books.map(b=>b.subject)])].sort((a,b)=>a.localeCompare(b,'ru'));}
  function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
  function button(text,fn){const b=el('button',text,'study-button');b.type='button';b.onclick=()=>Promise.resolve().then(fn).catch(report);return b;}
  function report(e){$('study-status').textContent=e?.message||String(e);}
  const callbacks=new Map();
  window.blessroomReply=(id,value,error)=>{const c=callbacks.get(id);if(!c)return;callbacks.delete(id);error?c.reject(new Error(error)):c.resolve(value);};
  function request(action,data={}){return new Promise((resolve,reject)=>{const id=uid();callbacks.set(id,{resolve,reject});window.webkit.messageHandlers.study.postMessage({id,action,...data});});}
  async function save(){const value=JSON.stringify(state);if(native?.saveStudy)native.saveStudy(value);else localStorage.setItem('blessroom.study.v1',value);await syncNotifications().catch(report);}
  let notificationQueue=Promise.resolve();
  function syncNotifications(){if(!native)return Promise.resolve();const data={enabled:state.notifications,items:state.homework.filter(h=>!h.done).map(h=>({id:h.id,subject:h.subject,text:h.text,date:h.date}))};const result=notificationQueue.catch(()=>{}).then(()=>request('notifications',data));notificationQueue=result;return result;}
  async function database(){if(db)return db;db=await new Promise((resolve,reject)=>{const r=indexedDB.open('blessroom-files',1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});return db;}
  async function stored(mode,id,value){const d=await database();return new Promise((resolve,reject)=>{const tx=d.transaction('files',mode==='get'?'readonly':'readwrite'),s=tx.objectStore('files');const r=mode==='get'?s.get(id):mode==='delete'?s.delete(id):s.put(value,id);tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);});}
  async function choose(kind){const files=await pickFiles(kind);for(const f of files)temporaryFiles.set(f.id,f);return files;}
  async function pickFiles(kind){
    if(native)return request('choose',{kind});
    return new Promise(resolve=>{const input=el('input');input.type='file';input.multiple=kind!=='schedule';input.accept=kind==='book'?'.pdf,.epub,.fb2,.doc,.docx':kind==='schedule'?'.json':kind==='photo'?'image/*':'';input.hidden=true;document.body.append(input);input.oncancel=()=>{input.remove();resolve([]);};input.onchange=async()=>{try{const files=[];for(const f of input.files){const id=uid();await stored('put',id,f);files.push({id,name:f.name,type:f.type});}resolve(files);}catch(e){report(e);resolve([]);}finally{input.remove();}};input.click();});
  }
  async function getFile(file){if(native){const data=await request('read',{fileId:file.id});const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));return new Blob([bytes]);}const blob=await stored('get',file.id);if(!blob)throw new Error('Файл не найден.');return blob;}
  async function removeFile(file){if(native)await request('remove',{fileId:file.id});else await stored('delete',file.id);}
  function openPanel(title){$('study-title').textContent=title;$('study-body').replaceChildren();$('study-status').textContent='';$('study-panel').showModal();document.dispatchEvent(new CustomEvent('blessroom-motion',{detail:true}));}
  $('study-panel').addEventListener('close',()=>{document.dispatchEvent(new CustomEvent('blessroom-motion',{detail:false}));const saved=new Set([...state.books,...state.homework.flatMap(h=>h.files)].map(f=>f.id));for(const [id,file] of temporaryFiles){if(!saved.has(id))removeFile(file).catch(report);}temporaryFiles.clear();});
  $('study-close').onclick=()=>$('study-panel').close();
  function updateDue(){const next=StudyRules.nextLesson(lessons(),$('hw-subject').value);$('hw-due').textContent=next?`К ${dateLabel(next.date)}`:'Сначала добавь этот предмет в расписание.';}
  function attachmentList(){const box=$('hw-files');box.replaceChildren();for(const f of pending){const row=el('div',undefined,'study-row');row.append(button(f.name,()=>openFile(f)),button('×',()=>{pending=pending.filter(x=>x.id!==f.id);attachmentList();}));box.append(row);}}
  function homeworkForm(item){
    editing=item?.id||null;pending=[...(item?.files||[])];const box=$('hw-form');box.replaceChildren();
    const select=el('select');select.id='hw-subject';select.setAttribute('aria-label','Предмет');for(const name of [...new Set([...subjects(),...(item?[item.subject]:[])])]){const option=el('option',name);select.append(option);}if(item)select.value=item.subject;select.onchange=updateDue;
    const due=el('p',undefined,'study-muted');due.id='hw-due';const text=el('textarea');text.id='hw-text';text.placeholder='Что задано?';text.setAttribute('aria-label','Суть домашнего задания');text.rows=4;text.value=item?.text||'';
    const actions=el('div',undefined,'study-row');for(const [label,kind] of [['Фото','photo'],['Файлы','attachment']])actions.append(button(label,async()=>{pending.push(...await choose(kind));attachmentList();}));
    actions.append(button('Вставить текст',async()=>{try{const t=native?await request('paste'):await navigator.clipboard.readText();text.setRangeText(t,text.selectionStart,text.selectionEnd,'end');}catch{report(new Error('Нажми и удерживай поле текста, затем «Вставить».'));text.focus();}}));
    const files=el('div');files.id='hw-files';const submit=button(item?'Сохранить изменения':'Задать на следующий урок',async()=>{
      const target=item?{lessonId:item.lessonId,date:item.date}:StudyRules.nextLesson(lessons(),select.value);
      if(!target)throw new Error('Добавь урок в расписание.');if(!text.value.trim()&&!pending.length)throw new Error('Напиши задание или добавь вложение.');
      // Recompute at save time, even if the form was left open overnight.
      const record={id:editing||uid(),subject:select.value,text:text.value.trim(),files:[...pending],...target,done:item?.done||false};
      const previous=state.homework;state.homework=[record,...previous.filter(h=>h.id!==record.id)];try{await save();}catch(e){state.homework=previous;throw e;}
      const removed=(item?.files||[]).filter(f=>!pending.some(p=>p.id===f.id));for(const f of removed)await removeFile(f);
      showHomework();
    });box.append(select,due,text,actions,files,submit);attachmentList();updateDue();if(item){select.disabled=true;due.textContent=`К ${dateLabel(item.date)}`;}
  }
  function showHomework(){
    if(!$('study-panel').open)openPanel('Домашние задания');else{$('study-title').textContent='Домашние задания';$('study-body').replaceChildren();}
    const body=$('study-body'),form=el('section');form.id='hw-form';body.append(form);homeworkForm();
    const list=el('section',undefined,'homework-list');list.append(el('h3','Задания'));for(const h of [...state.homework].sort((a,b)=>new Date(a.date)-new Date(b.date))){const card=el('article',undefined,'study-card');card.append(el('strong',`${h.subject}${h.done?' · выполнено':''}`),el('p',`К ${dateLabel(h.date)}`,'study-muted'),el('p',h.text));for(const f of h.files)card.append(button(f.name,()=>openFile(f)));const row=el('div',undefined,'study-row');row.append(button(h.done?'Вернуть':'Готово',async()=>{h.done=!h.done;await save();showHomework();}),button('Изменить',()=>{homeworkForm(h);form.scrollIntoView({block:'start'});}),button('Удалить',async()=>{if(!confirm('Удалить это домашнее задание?'))return;state.homework=state.homework.filter(x=>x.id!==h.id);await save();for(const f of h.files)await removeFile(f);showHomework();}));card.append(row);list.append(card);}if(!state.homework.length)list.append(el('p','Здесь будут задания к конкретным датам.','study-muted'));body.append(list);
  }
  function showBooks(){
    if(!$('study-panel').open)openPanel('Учебники');else{$('study-title').textContent='Учебники';$('study-body').replaceChildren();}
    const body=$('study-body');
    if(!subjects().length)body.append(el('p','Добавь предмет в расписание, чтобы загрузить учебник.'));
    for(const name of subjects()){
      const books=state.books.filter(b=>b.subject===name),section=el('section',undefined,'study-card library-subject'),heading=el('div',undefined,'library-heading');
      const upload=iconButton('plus',`Добавить учебник: ${name}`,async()=>{const files=await choose('book');const accepted=[];let invalid=false;for(const f of files){if(!/\.(pdf|epub|fb2|doc|docx)$/i.test(f.name)){await removeFile(f);invalid=true;}else accepted.push({...f,subject:name});}state.books.push(...accepted);await save();showBooks();if(invalid)report(new Error('Этот файл не удалось добавить как учебник.'));});
      heading.append(el('h3',name),el('span',String(books.length),'book-count'));section.append(heading);
      for(const [index,b] of books.entries()){const row=el('div',undefined,'book-row');row.append(button(b.name,()=>openFile(b,true)),iconButton('trash',`Удалить ${b.name}`,async()=>{if(!confirm(`Удалить «${b.name}»?`))return;state.books=state.books.filter(x=>x.id!==b.id);await save();await removeFile(b);showBooks();}));row.append(index===books.length-1?upload:el('span'));section.append(row);}
      if(!books.length){const row=el('div',undefined,'book-row empty-books');row.append(el('span','Учебников пока нет','study-muted'),el('span'),upload);section.append(row);}
      body.append(section);
    }
  }
  function iconButton(icon,label,fn){const b=button('',fn);b.classList.add('icon-button');b.setAttribute('aria-label',label);b.title=label;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',icon==='trash'?'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7':'M12 5v14M5 12h14');svg.append(path);b.append(svg);return b;}
  async function showSettings(){
    openPanel('Настройки');const label=el('label',undefined,'study-card notification-setting'),toggle=el('input');toggle.type='checkbox';toggle.checked=state.notifications;label.append(toggle,document.createTextNode('Напоминать о ДЗ за двое суток'));$('study-body').append(label,el('p','Время напоминания — время начала урока, на два календарных дня раньше. Если осталось меньше двух суток, напоминание придёт сразу. Выполненные задания не напоминаются.','study-muted'));
    toggle.onchange=async()=>{try{if(!native)throw new Error('Фоновые уведомления доступны в iOS-приложении.');if(toggle.checked){const granted=await request('authorize');if(!granted)throw new Error('Уведомления запрещены. Разреши их в настройках iPhone → Blessroom.');}state.notifications=toggle.checked;await save();report({message:state.notifications?'Напоминания включены.':'Напоминания выключены.'});}catch(e){toggle.checked=state.notifications;report(e);}};
    const section=el('section',undefined,'study-card');section.append(el('h3','Расписание'),button('Экспорт расписания',async()=>{
      const json=JSON.stringify({format:'blessroom.schedule',version:1,exportedAt:new Date().toISOString(),lessons:lessons()},null,2),filename=`Blessroom-${Schedule.dateKey(new Date())}.json`;
      if(native){await request('exportSchedule',{filename,json});return;}
      const url=URL.createObjectURL(new Blob([json],{type:'application/json'})),link=el('a');link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }),button('Импорт расписания',async()=>{
      const files=await choose('schedule');if(!files.length)return;try{const imported=StudyRules.importSchedule(await (await getFile(files[0])).text());if(!confirm(`Заменить расписание? В файле ${imported.length} занятий. Домашние задания и учебники сохранятся.`))return;document.dispatchEvent(new CustomEvent('blessroom-import-schedule',{detail:imported}));report({message:'Расписание импортировано.'});}finally{for(const f of files){await removeFile(f);temporaryFiles.delete(f.id);}}
    }));$('study-body').append(section);
  }
  $('open-homework').onclick=showHomework;$('open-books').onclick=showBooks;$('open-settings').onclick=()=>showSettings().catch(report);
  // Reschedule future due dates after edits to the weekly timetable.
  document.addEventListener('blessroom-schedule-changed',async()=>{const schedule=lessons();for(const h of state.homework){if(h.done||new Date(h.date)<=new Date())continue;const l=schedule.find(l=>l.id===h.lessonId);if(!l)continue;const d=new Date(h.date);d.setDate(d.getDate()+l.day-Schedule.weekday(d));d.setHours(Math.floor(l.start/60),l.start%60,0,0);h.date=d.toISOString();h.subject=l.name;}try{await save();}catch(e){report(e);}});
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
    for(const [id,delta] of [['reader-smaller',-2],['reader-larger',2]])$(id).onclick=()=>{ratio=total<=1?0:page/(total-1);font=Math.max(12,Math.min(36,font+delta));load();};
    let x;frame.addEventListener('load',()=>{const d=frame.contentDocument;d.addEventListener('touchstart',e=>{x=e.touches.length===1?e.touches[0].clientX:null;},{passive:true});d.addEventListener('touchend',e=>{if(x==null)return;const dx=e.changedTouches[0].clientX-x;if(Math.abs(dx)>45)$(dx<0?'reader-next':'reader-prev').click();x=null;},{passive:true});});
    const resize=()=>{ratio=total<=1?0:page/(total-1);load();};window.addEventListener('resize',resize);readerCleanup=()=>window.removeEventListener('resize',resize);load();
  }
})();
