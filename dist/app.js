(() => {
  'use strict';
  const {toMinutes,time,validate,bounds,read,weekday,shiftDate,dateKey}=Schedule;
  const KEY='ritm.schedule.v1';
  function isTextField(target){return target instanceof Element&&Boolean(target.closest('input,textarea'));}
  for(const type of ['selectstart','contextmenu','dragstart'])document.addEventListener(type,event=>{if(!isTextField(event.target))event.preventDefault();},true);
  document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'&&!isTextField(event.target))event.preventDefault();});

  const fullDays=['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'];
  const shortDays=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  const $=id=>document.getElementById(id);
  const grid=$('week-grid'),scroller=$('schedule-scroll'),editor=$('editor'),form=$('lesson-form');
  const subject=$('subject'),start=$('start'),end=$('end'),error=$('form-error');
  let lessons=[],storageAvailable=true,editing=null,selectedDay=0,opener=null,undoItem=null,toastTimer,hold=null,suppressClickUntil=0,lastDate='',menuMode='edit',selectedColor=0,layout=null;
  try{lessons=read(window.ritmNative?window.ritmNative.getSchedule():localStorage.getItem(KEY));}catch{storageAvailable=false;}
  let swipeMotion=null,swipePaint=0;
  let hour=76,viewDate=new Date(),calendarMonth=new Date(),pendingDate=new Date();
  function dateLabel(date,month=true){return date.toLocaleDateString('ru-RU',month?{day:'numeric',month:'long'}:{day:'numeric'});}
  function persist(next){try{const json=JSON.stringify(next);if(window.ritmNative)window.ritmNative.saveSchedule(json);else localStorage.setItem(KEY,json);storageAvailable=true;}catch{storageAvailable=false;}lessons=next;document.dispatchEvent(new Event('blessroom-schedule-changed'));if(!storageAvailable)showToast('Память недоступна. Изменения сохранятся до закрытия.');}
  function newId(){if(crypto.randomUUID)return crypto.randomUUID();const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;return Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('');}
  function element(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
  function motionBusy(busy){document.dispatchEvent(new CustomEvent('blessroom-motion',{detail:busy}));}
  function haptic(){if(window.ritmNative?.haptic)window.ritmNative.haptic();else navigator.vibrate?.(15);}
  function tone(name){let n=0;for(const char of name.toLowerCase())n=(n*31+char.charCodeAt(0))>>>0;return n%5;}
  function updateDateLabel(){
    const label=$('week-range'),key=dateKey(viewDate);if(label.dataset.date===key)return;
    const previous=label.dataset.day;label.dataset.date=key;label.dataset.day=String(viewDate.getDate());
    for(const animation of label.getAnimations({subtree:true}))animation.cancel();
    const window=element('span','date-number-window'),digit=element('span','date-number',String(viewDate.getDate())),rest=element('span','date-rest',new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric'}).formatToParts(viewDate).filter(p=>p.type!=='day').map(p=>p.value).join('').trim());window.append(digit);label.replaceChildren(window,document.createTextNode(' '),rest);
    $('open-calendar').setAttribute('aria-label',`Выбрать дату, ${viewDate.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})}`);
    if(previous!==undefined&&previous!==String(viewDate.getDate())&&!matchMedia('(prefers-reduced-motion: reduce)').matches){const old=element('span','date-number date-number-old',previous);old.setAttribute('aria-hidden','true');window.append(old);const options={duration:160,easing:'cubic-bezier(.2,.8,.2,1)'};digit.animate([{transform:'translateY(-105%)'},{transform:'translateY(0)'}],options);old.animate([{transform:'translateY(0)'},{transform:'translateY(105%)'}],options).finished.catch(()=>{}).finally(()=>old.remove());}
  }
  function openHolidayInfo(name,date){
    const panel=element('dialog','compact-dialog holiday-dialog'),heading=element('div','study-heading'),close=element('button','close-button','×');close.type='button';close.setAttribute('aria-label','Закрыть справку');close.onclick=()=>panel.close();heading.append(element('h2','',name),close);panel.append(heading,element('p','study-muted',date.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})));document.body.append(panel);panel.addEventListener('close',()=>{panel.remove();motionBusy(Boolean(document.querySelector('dialog[open]')));},{once:true});motionBusy(true);panel.showModal();
  }
  function render(){
    if(swipeMotion){swipeMotion.needsRender=true;return;}
    cancelHold();const scrollTop=scroller.scrollTop,scrollLeft=scroller.scrollLeft;
    lastDate=new Date().toDateString();updateDateLabel();layout=drawDay(grid,viewDate);updateNow();scroller.scrollTop=scrollTop;scroller.scrollLeft=scrollLeft;
  }
  function drawDay(grid,viewDate){
    const today=new Date();
    const shownDay=weekday(viewDate),isToday=dateKey(viewDate)===dateKey(today);
    grid.classList.add('single-day');
    const holiday=Holidays.info(viewDate);grid.style.setProperty('--day-header-height',holiday?'76px':matchMedia('(max-width:600px)').matches?'46px':'62px');
    const range=bounds(lessons.filter(l=>l.day===shownDay)); const headerHeight=parseFloat(getComputedStyle(grid).getPropertyValue('--day-header-height')); const height=Math.max(1,scroller.getBoundingClientRect().height-headerHeight); const layout=Schedule.geometry(lessons.filter(l=>l.day===shownDay),range.start,range.end,height);const hour=height*60/(range.end-range.start);
    let study={};try{study=JSON.parse(window.ritmNative?.getStudy?.()||localStorage.getItem('blessroom.study.v1')||'{}');}catch{}
    grid.style.setProperty('--track-height',`${layout.height}px`);grid.style.setProperty('--hour',`${hour}px`);grid.replaceChildren();
    const corner=element('div','corner');corner.innerHTML='<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg>';grid.append(corner);
    const head=element('div',`day-header${isToday?' today':''}${shownDay===6?' weekend':''}`);
    head.append(element('span','day-name',fullDays[shownDay]+(isToday?',':'')));if(isToday)head.append(element('span','today-label','сегодня'));head.setAttribute('aria-label',`${fullDays[shownDay]}, ${dateLabel(viewDate)}`);if(holiday){head.classList.add('has-holiday');const badge=element('button','holiday-badge');badge.type='button';badge.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/></svg><span>Праздничный день</span>';badge.setAttribute('aria-label',`Праздничный день, ${holiday.name}`);badge.onclick=()=>openHolidayInfo(holiday.name,viewDate);head.append(badge);}grid.append(head);
    const axis=element('div','time-axis');axis.setAttribute('aria-hidden','true');for(let minute=range.start;minute<range.end-15;minute+=60){const label=element('span','time-label',time(minute));label.style.top=`${layout.y(minute)}px`;axis.append(label);}const lastLabel=element('span','time-label',time(range.end));lastLabel.style.top=`${layout.height}px`;axis.append(lastLabel);grid.append(axis);
    for(const day of [shownDay]){
      const track=element('div',`day-track${isToday?' today':''}${day===6?' weekend':''}`);
      for(let minute=range.start+30;minute<range.end;minute+=30){const line=element('i',`grid-line${(minute-range.start)%60===0?' major':''}`);line.setAttribute('aria-hidden','true');line.style.top=`${layout.y(minute)}px`;track.append(line);}
      track.dataset.day=day;track.tabIndex=0;track.setAttribute('role','group');track.setAttribute('aria-label',`${fullDays[day]}. Нажми Enter, чтобы добавить занятие.`);
      track.addEventListener('click',event=>{if(event.target.closest('.lesson')||performance.now()<suppressClickUntil)return;const y=event.clientY-track.getBoundingClientRect().top;openEditor(day,Math.min(1380,Math.max(0,Math.round(layout.at(y)/5)*5)),null,track);});
      track.addEventListener('keydown',event=>{if(event.target!==track)return;if(event.key==='Enter'||event.key===' '){event.preventDefault();openEditor(day,540,null,track);}});
      const items=lessons.filter(item=>item.day===day).sort((a,b)=>a.start-b.start);
      for(const item of items){
        const size=layout.y(item.end)-layout.y(item.start);
        const card=element('article',`lesson${size<40?' tiny':size<65?' compact':''}`);card.tabIndex=0;card.setAttribute('role','group');card.dataset.id=item.id;card.dataset.tone=item.color??tone(item.name);card.style.top=`${layout.y(item.start)+1}px`;card.style.height=`${Math.max(46,size-2)}px`;card.style.minHeight='0';card.setAttribute('aria-label',`${item.name}, ${time(item.start)}–${time(item.end)}. Удерживай для меню действий.`);
        const timeText=element('span','lesson-time',`${time(item.start)} — ${time(item.end)}`),nameText=element('span','lesson-name',item.name);card.append(nameText,timeText);
        const accessories=element('div','lesson-accessories'),shownDate=dateKey(viewDate);
        const grade=(study.grades||[]).find(g=>g.lessonId===item.id&&g.date===shownDate);
        function accessory(label,text,action){const b=element('button','lesson-accessory',text);b.type='button';b.setAttribute('aria-label',label);for(const type of ['pointerdown','keydown'])b.addEventListener(type,event=>event.stopPropagation());b.onclick=event=>{event.stopPropagation();cancelHold();action();};accessories.append(b);return b;}
        if(grade){const badge=accessory(`Оценка ${grade.value}: ${item.name}`,grade.value,()=>document.dispatchEvent(new CustomEvent('blessroom-edit-grade',{detail:{lesson:item,date:shownDate}})));badge.classList.add('lesson-grade');badge.dataset.gradeBand=StudyRules.gradeBand(grade.value);badge.title=grade.comment||`Оценка ${grade.value}`;}
        const homework=(study.homework||[]).filter(h=>dateKey(new Date(h.date))===shownDate&&(h.lessonId===item.id||h.subject===item.name&&new Date(h.date).getHours()*60+new Date(h.date).getMinutes()===item.start));
        if(homework.length)accessory(`Посмотреть ДЗ: ${item.name}`,'Д/з',()=>document.dispatchEvent(new CustomEvent('blessroom-view-homework',{detail:{ids:homework.map(h=>h.id),date:shownDate}}))).classList.add('lesson-homework');
        if(accessories.children.length){card.classList.add('has-accessories');card.append(accessories);}
        card.addEventListener('click',event=>{event.stopPropagation();if(performance.now()<suppressClickUntil)return;});
        card.addEventListener('pointerdown',event=>{if(event.button!==0)return;cancelHold();hold={card,item,x:event.clientX,y:event.clientY,pointer:event.pointerId,timer:setTimeout(()=>openActions(item,card),400)};});
        card.addEventListener('contextmenu',event=>event.preventDefault());
        card.addEventListener('keydown',event=>{if(['Delete','Backspace','Enter',' '].includes(event.key)){event.preventDefault();openActions(item,card);}});
        track.append(card);
      }
      grid.append(track);
    }
    return layout;
  }
  function updateNow(){if(swipeMotion)return;grid.querySelectorAll('.now-line').forEach(el=>el.remove());const date=new Date();if(date.toDateString()!==lastDate){if(viewDate.toDateString()===lastDate)viewDate=date;render();return;}if(dateKey(viewDate)!==dateKey(date))return;const range=bounds(lessons.filter(l=>l.day===weekday(viewDate))),minute=date.getHours()*60+date.getMinutes();if(minute<range.start||minute>range.end)return;const track=grid.querySelector(`.day-track[data-day="${(date.getDay()+6)%7}"]`);const line=element('div','now-line');line.style.top=`${layout.y(minute)}px`;line.setAttribute('aria-hidden','true');track?.append(line);}
  function cancelHold(){if(!hold)return;clearTimeout(hold.timer);hold=null;}
  document.addEventListener('pointermove',event=>{if(hold&&Math.hypot(event.clientX-hold.x,event.clientY-hold.y)>8)cancelHold();},{passive:true});
  document.addEventListener('pointerup',cancelHold);document.addEventListener('pointercancel',cancelHold);scroller.addEventListener('scroll',cancelHold,{passive:true});document.addEventListener('visibilitychange',()=>{cancelHold();if(!document.hidden)updateNow();});window.addEventListener('blur',cancelHold);
  function commitChange(before,after,message){
    undoItem={before:before?{...before}:null,after:after?{...after}:null,date:new Date(viewDate)};
    const id=before?.id||after.id;persist([...lessons.filter(l=>l.id!==id),...(after?[after]:[])]);render();showToast(message,true);
  }
  function removeLesson(item){cancelHold();commitChange(item,null,'Занятие удалено');haptic();}
  function openEditor(day,minute,item,source){
    abortSwipe();
    if(!item)minute=Math.min(1190,Math.max(480,Math.round(minute/5)*5));
    cancelHold();setMode('edit');opener=source;editing=item?.id??null;selectedDay=day;error.textContent='';subject.removeAttribute('aria-invalid');start.removeAttribute('aria-invalid');end.removeAttribute('aria-invalid');
    $('editor-day').textContent=fullDays[day];$('editor-title').textContent=item?'Твоё занятие':'Новое занятие';$('save-lesson').firstChild.textContent=item?'Сохранить изменения':'Добавить в расписание ';$('save-lesson').lastElementChild.hidden=Boolean(item);
    subject.value=item?.name??'';start.value=time(item?.start??minute);
    selectedColor=item?.color??(item?tone(item.name):0);updateColors();
    const next=lessons.filter(l=>l.day===day&&l.start>minute).sort((a,b)=>a.start-b.start)[0];
    end.value=time(item?.end??Math.min(minute+95,next?.start??1195,1195));
    updateDuration();document.body.style.overflow='hidden';motionBusy(true);editor.showModal();
    // Keep the time controls visible on phones instead of opening the keyboard immediately.
    if(matchMedia('(max-width:600px)').matches)$('editor-title').focus({preventScroll:true});else subject.focus();
  }
  function setMode(mode){menuMode=mode;$('lesson-fields').hidden=false;}
  const contextMenu=$('lesson-context');let contextItem=null,contextDismissUntil=0;
  function closeContext(){contextMenu.close();motionBusy(false);}
  function openActions(item,source){
    abortSwipe();cancelHold();contextItem=item;opener=source;suppressClickUntil=performance.now()+120;
    $('context-buttons').hidden=false;$('context-days').hidden=true;$('context-error').textContent='';
    $('context-title').textContent=`${item.name}, ${time(item.start)}–${time(item.end)}`;
    const rect=source.getBoundingClientRect();contextMenu.showModal();contextMenu.tabIndex=-1;contextMenu.focus({preventScroll:true});
    contextDismissUntil=performance.now()+120;document.addEventListener('pointerup',()=>{contextDismissUntil=performance.now()+120;},{once:true});
    const width=contextMenu.offsetWidth,height=contextMenu.offsetHeight,shell=getComputedStyle(document.querySelector('.app-shell')),safeTop=Math.max(12,parseFloat(shell.paddingTop)+8),safeBottom=Math.max(12,parseFloat(shell.paddingBottom)+8);
    contextMenu.style.left=`${Math.max(10,Math.min(innerWidth-width-10,rect.right-width))}px`;
    contextMenu.style.top=`${Math.max(safeTop,Math.min(innerHeight-height-safeBottom,rect.bottom+6))}px`;
    motionBusy(true);haptic();
  }
  contextMenu.addEventListener('click',event=>{if(event.target===contextMenu&&performance.now()>contextDismissUntil){const r=contextMenu.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeContext();}});
  contextMenu.addEventListener('close',()=>motionBusy(Boolean(document.querySelector('dialog[open]'))));
  $('context-edit').onclick=()=>{const item=contextItem;closeContext();openEditor(item.day,item.start,item,opener);};
  $('context-delete').onclick=()=>{const item=contextItem;closeContext();removeLesson(item);};
  $('context-homework').onclick=()=>{const item=contextItem;closeContext();document.dispatchEvent(new CustomEvent('blessroom-add-homework',{detail:{subject:item.name}}));};
  $('context-grade').onclick=()=>{const item=contextItem;closeContext();document.dispatchEvent(new CustomEvent('blessroom-edit-grade',{detail:{lesson:item,date:dateKey(viewDate)}}));};
  $('context-move').onclick=()=>{
    $('context-buttons').hidden=true;const days=$('context-days');days.replaceChildren();days.hidden=false;
    fullDays.forEach((name,day)=>{const b=element('button','context-day',shortDays[day]);b.type='button';b.setAttribute('aria-label',name);b.disabled=day===contextItem.day;b.onclick=()=>{
      const current=lessons.find(l=>l.id===contextItem.id);if(!current){closeContext();return;}
      const moved={...current,day},problem=validate(moved,lessons);if(problem){$('context-error').textContent=problem;return;}
      closeContext();commitChange(current,moved,`Перенесено: ${fullDays[day].toLowerCase()}`);viewDate=shiftDate(viewDate,day-weekday(viewDate));render();
    };days.append(b);});contextMenu.style.top=`${Math.max(10,Math.min(parseFloat(contextMenu.style.top),innerHeight-contextMenu.offsetHeight-10))}px`;
  };
  let closing=false,drag=null;
  function closeEditor(){
    if(closing||!editor.open)return;closing=true;
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:70;
    const exit=editor.animate([{transform:editor.style.transform||'translate3d(0,0,0)'},{transform:'translate3d(0,105%,0)'}],{duration,easing:'cubic-bezier(.3,0,.7,1)',fill:'forwards'});
    exit.finished.catch(()=>{}).then(()=>{editor.close();exit.cancel();editor.style.transform='';closing=false;motionBusy(false);});
  }
  editor.addEventListener('cancel',event=>{event.preventDefault();closeEditor();});
  const handle=editor;
  handle.addEventListener('pointerdown',event=>{if(closing||event.button!==0||event.target.closest('button,input,label,select,textarea')||!event.target.closest('.sheet-top')&&event.clientY>editor.getBoundingClientRect().top+28)return;drag={id:event.pointerId,y:event.clientY,t:performance.now(),distance:0};handle.setPointerCapture(event.pointerId);editor.classList.add('dragging');event.preventDefault();});
  handle.addEventListener('pointermove',event=>{if(!drag||drag.id!==event.pointerId)return;drag.distance=Math.max(0,event.clientY-drag.y);editor.style.transform=`translateY(${drag.distance}px)`;});
  function endDrag(event){if(!drag||drag.id!==event.pointerId)return;const d=drag;drag=null;editor.classList.remove('dragging');if(event.type!=='pointercancel'&&(d.distance>60||(d.distance>12&&d.distance/(performance.now()-d.t)>.45))){closeEditor();}else{editor.animate([{transform:editor.style.transform||'translateY(0)'},{transform:'translateY(0)'}],{duration:75,easing:'ease-out'});editor.style.transform='';}}
  handle.addEventListener('pointerup',endDrag);handle.addEventListener('pointercancel',endDrag);
  $('close-editor').addEventListener('click',closeEditor);
  editor.addEventListener('close',()=>{document.body.style.overflow='';const target=editing?grid.querySelector(`.lesson[data-id="${editing}"]`):grid.querySelector(`.day-track[data-day="${selectedDay}"]`);(target??(opener?.isConnected?opener:null))?.focus({preventScroll:true});});
  let backdropStart=false;editor.addEventListener('pointerdown',event=>{backdropStart=event.target===editor&&outsideDialog(event);});editor.addEventListener('click',event=>{if(backdropStart&&event.target===editor&&outsideDialog(event))closeEditor();backdropStart=false;});
  function outsideDialog(event){const r=editor.getBoundingClientRect();return event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom;}
  function updateColors(){document.querySelectorAll('[data-color]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.color)===selectedColor)));}
  document.querySelectorAll('[data-color]').forEach(button=>button.addEventListener('click',()=>{selectedColor=Number(button.dataset.color);updateColors();}));
  const timeControls=[];
  for(const input of [start,end]){
    input.type='hidden';const wrapper=element('div','time-pickers'),hours=element('select'),minutes=element('select');
    hours.setAttribute('aria-label',input===start?'Час начала':'Час окончания');minutes.setAttribute('aria-label',input===start?'Минуты начала':'Минуты окончания');
    for(let h=8;h<=19;h++){const option=element('option','',String(h).padStart(2,'0'));option.value=String(h);hours.append(option);}
    for(let m=0;m<60;m+=5){const option=element('option','',String(m).padStart(2,'0'));option.value=String(m);minutes.append(option);}
    for(const select of [hours,minutes])select.onchange=()=>{input.value=`${hours.value.padStart(2,'0')}:${minutes.value.padStart(2,'0')}`;input.dispatchEvent(new Event('change'));updateDuration();};
    wrapper.append(hours,element('span','',':'),minutes);input.after(wrapper);timeControls.push({input,hours,minutes});
  }
  function syncTimes(){for(const {input,hours,minutes} of timeControls){const [h,m]=input.value.split(':').map(Number);for(const [select,value] of [[hours,h],[minutes,m]]){select.querySelectorAll('[data-legacy]').forEach(n=>n.remove());if(![...select.options].some(o=>Number(o.value)===value)){const option=element('option','',String(value).padStart(2,'0'));option.value=String(value);option.hidden=true;option.dataset.legacy='true';select.append(option);}select.value=String(value);}}}
  function updateDuration(){syncTimes();const duration=toMinutes(end.value)-toMinutes(start.value);document.querySelectorAll('[data-duration]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.duration)===duration)));}
  document.querySelectorAll('[data-duration]').forEach(button=>button.addEventListener('click',()=>{const minute=toMinutes(start.value);if(!Number.isFinite(minute))return;end.value=time(Math.min(1195,minute+Number(button.dataset.duration)));error.textContent='';updateDuration();}));
  start.addEventListener('change',()=>{error.textContent='';if(toMinutes(end.value)<=toMinutes(start.value))end.value=time(Math.min(1195,toMinutes(start.value)+95));updateDuration();});end.addEventListener('change',()=>{error.textContent='';updateDuration();});subject.addEventListener('input',()=>{error.textContent='';subject.removeAttribute('aria-invalid');});
  form.addEventListener('submit',event=>{
    event.preventDefault();if(menuMode!=='edit')return;const item={id:editing??newId(),day:selectedDay,name:subject.value.trim(),start:toMinutes(start.value),end:toMinutes(end.value),color:selectedColor};
    const problem=validate(item,lessons);if(problem){error.textContent=problem;const field=!item.name?subject:!Number.isFinite(item.start)?start:end;field.setAttribute('aria-invalid','true');field.focus();return;}
    const before=lessons.find(l=>l.id===item.id);commitChange(before,item,before?'Занятие изменено':'Занятие добавлено');editing=item.id;closeEditor();
  });
  function showToast(message,canUndo=false){
    clearTimeout(toastTimer);$('toast-text').textContent=message;$('undo').hidden=!canUndo;$('toast').classList.add('visible');
    const duration=canUndo?9000:3500,line=$('toast-progress');line.getAnimations().forEach(a=>a.cancel());line.animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],{duration,easing:'linear',fill:'forwards'});
    toastTimer=setTimeout(()=>{$('toast').classList.remove('visible');undoItem=null;},duration);
  }
  $('undo').addEventListener('click',()=>{
    if(!undoItem)return;const {before,after,date}=undoItem,id=before?.id||after.id,next=lessons.filter(l=>l.id!==id);
    if(before){const problem=validate(before,next);if(problem){showToast('Не удалось отменить: это время уже занято.');return;}next.push(before);}
    persist(next);viewDate=date;undoItem=null;render();$('toast').classList.remove('visible');clearTimeout(toastTimer);
  });
  window.addEventListener('storage',event=>{if(event.key!==KEY)return;lessons=read(event.newValue);undoItem=null;render();showToast('Расписание обновлено в другой вкладке');});
  document.addEventListener('blessroom-import-schedule',event=>{persist(event.detail);undoItem=null;render();showToast('Расписание импортировано');});
  document.addEventListener('blessroom-study-changed',render);
  const calendar=$('calendar'),swipeSurface=document.documentElement;
  function showDate(date){viewDate=new Date(date.getFullYear(),date.getMonth(),date.getDate());render();}
  // Adjacent opaque pages move as one track; no crossfade or superposed grids.
  let daySwipe=null,dayTransition=false;
  const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  function beginSwipe(direction){
    cancelHold();motionBusy(true);
    const stage=element('div','day-swipe-stage'),neighbor=element('div','week-grid single-day swipe-neighbor'),width=scroller.clientWidth;
    neighbor.inert=true;neighbor.setAttribute('aria-hidden','true');stage.setAttribute('aria-busy','true');
    grid.before(stage);stage.append(grid,neighbor);grid.inert=true;
    swipeMotion={stage,neighbor,width,direction,dx:0,animation:null,committed:false};setNeighbor(direction);return swipeMotion;
  }
  function setNeighbor(direction){
    const m=swipeMotion;if(!m)return;m.direction=direction;m.neighbor.style.left=`${direction*100}%`;drawDay(m.neighbor,shiftDate(viewDate,direction));
  }
  function paintSwipe(){
    swipePaint=0;const m=swipeMotion;if(m)m.stage.style.transform=`translate3d(${m.dx}px,0,0)`;
  }
  function finishSwipe(){
    const m=swipeMotion;if(!m)return;swipeMotion=null;dayTransition=false;cancelAnimationFrame(swipePaint);swipePaint=0;
    m.animation?.cancel();m.stage.before(grid);grid.inert=false;m.stage.remove();motionBusy(Boolean(document.querySelector('dialog[open]')));render();
  }
  function settleSwipe(commit){
    const m=swipeMotion;if(!m)return;cancelAnimationFrame(swipePaint);paintSwipe();dayTransition=true;m.committed=commit;
    const to=commit?-m.direction*m.width:0,remaining=Math.abs(to-m.dx),duration=reducedMotion()?0:commit?Math.max(90,Math.min(180,remaining/Math.max(.8,m.speed||0))):110;
    if(commit){viewDate=shiftDate(viewDate,m.direction);updateDateLabel();}
    if(!duration){finishSwipe();return;}
    m.animation=m.stage.animate([{transform:`translate3d(${m.dx}px,0,0)`},{transform:`translate3d(${to}px,0,0)`}],{duration,easing:'cubic-bezier(.22,.85,.25,1)',fill:'forwards'});
    m.animation.finished.catch(()=>{}).finally(()=>{if(swipeMotion===m)finishSwipe();});
  }
  function changeDay(direction){
    if(document.querySelector('dialog[open]'))return;abortSwipe();
    if(reducedMotion()){showDate(shiftDate(viewDate,direction));return;}
    beginSwipe(direction);settleSwipe(true);
  }
  swipeSurface.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||document.querySelector('dialog[open]'))return;
    if(dayTransition)finishSwipe();suppressClickUntil=0;
    if(event.target.closest('input,select,textarea,button'))return;
    daySwipe={id:event.pointerId,x:event.clientX,y:event.clientY,t:performance.now(),dx:0,dy:0,active:false,samples:[{x:event.clientX,t:performance.now()}]};
  },{capture:true});
  swipeSurface.addEventListener('pointermove',event=>{
    const s=daySwipe;if(!s||s.id!==event.pointerId)return;if(document.querySelector('dialog[open]')){abortSwipe();return;}
    s.dx=event.clientX-s.x;s.dy=event.clientY-s.y;const now=performance.now();s.samples.push({x:event.clientX,t:now});while(s.samples.length>2&&s.samples[1].t<now-80)s.samples.shift();
    if(s.vertical)return;
    if(!s.active){
      if(Math.abs(s.dy)>10&&Math.abs(s.dy)>=Math.abs(s.dx)){s.vertical=true;cancelHold();return;}
      if(Math.abs(s.dx)<8||Math.abs(s.dx)<Math.abs(s.dy)*1.3)return;
      s.active=true;cancelHold();swipeSurface.setPointerCapture(event.pointerId);if(!reducedMotion())beginSwipe(s.dx<0?1:-1);
    }
    suppressClickUntil=performance.now()+160;
    if(swipeMotion){const direction=s.dx<0?1:-1;if(swipeMotion.direction!==direction)setNeighbor(direction);swipeMotion.dx=Math.max(-swipeMotion.width,Math.min(swipeMotion.width,s.dx));if(!swipePaint)swipePaint=requestAnimationFrame(paintSwipe);}
  });
  function endDaySwipe(event){
    const s=daySwipe;if(!s||s.id!==event.pointerId)return;daySwipe=null;
    if(swipeSurface.hasPointerCapture(s.id))swipeSurface.releasePointerCapture(s.id);if(!s.active){if(s.vertical)suppressClickUntil=performance.now()+180;return;}
    suppressClickUntil=performance.now()+180;if(swipeMotion&&scroller.clientWidth!==swipeMotion.width){finishSwipe();return;}
    const distance=Math.abs(s.dx),sample=s.samples[0],speed=(event.clientX-sample.x)/Math.max(1,performance.now()-sample.t),commit=event.type==='pointerup'&&(distance>=24||distance>=14&&Math.abs(speed)>.3&&speed*s.dx>0)&&Math.abs(s.dx)>Math.abs(s.dy);
    if(swipeMotion){swipeMotion.speed=Math.abs(speed);settleSwipe(commit);}else if(commit)showDate(shiftDate(viewDate,s.dx<0?1:-1));
  }
  function abortSwipe(){const s=daySwipe;daySwipe=null;if(s&&swipeSurface.hasPointerCapture(s.id))swipeSurface.releasePointerCapture(s.id);finishSwipe();cancelHold();}
  swipeSurface.addEventListener('pointerup',endDaySwipe);swipeSurface.addEventListener('pointercancel',endDaySwipe);
  swipeSurface.addEventListener('lostpointercapture',()=>{if(daySwipe?.active)abortSwipe();});
  window.addEventListener('blur',abortSwipe);document.addEventListener('visibilitychange',()=>{if(document.hidden)abortSwipe();});window.addEventListener('resize',abortSwipe);
  swipeSurface.addEventListener('click',event=>{if(!document.querySelector('dialog[open]')&&(daySwipe?.active||dayTransition||performance.now()<suppressClickUntil)){event.preventDefault();event.stopPropagation();}},true);
  scroller.addEventListener('keydown',event=>{if(event.target!==scroller||!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();changeDay(event.key==='ArrowLeft'?-1:1);});
  const monthNames=Array.from({length:12},(_,month)=>new Date(2026,month,1).toLocaleDateString('ru-RU',{month:'long'}));
  monthNames.forEach((name,index)=>{const option=element('option','',name);option.value=index;$('calendar-month').append(option);});
  function drawCalendar(){
    const year=calendarMonth.getFullYear(),month=calendarMonth.getMonth(),years=$('calendar-year');
    years.replaceChildren();for(let y=Math.min(1900,year);y<=Math.max(2100,year);y++){const o=element('option','',y);o.value=y;years.append(o);}years.value=year;$('calendar-month').value=month;
    const days=$('calendar-days');days.replaceChildren();const first=new Date(year,month,1),startDate=shiftDate(first,-weekday(first));
    const cells=Math.ceil((weekday(first)+new Date(year,month+1,0).getDate())/7)*7;
    for(let i=0;i<cells;i++){
      const date=shiftDate(startDate,i),button=element('button',`calendar-day${date.getMonth()!==month?' adjacent-month':''}${dateKey(date)===dateKey(pendingDate)?' selected':''}${dateKey(date)===dateKey(new Date())?' calendar-current':''}`,date.getDate());
      button.type='button';button.setAttribute('aria-label',date.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}));button.setAttribute('aria-pressed',String(dateKey(date)===dateKey(pendingDate)));
      button.addEventListener('click',()=>{
        if(dateKey(date)===dateKey(pendingDate))return;
        pendingDate=date;
        if(date.getMonth()!==calendarMonth.getMonth()||date.getFullYear()!==calendarMonth.getFullYear()){calendarMonth=new Date(date.getFullYear(),date.getMonth(),1);drawCalendar();}
        else{
          const previous=days.querySelector('.selected');previous?.classList.remove('selected');previous?.setAttribute('aria-pressed','false');previous?.classList.add('calendar-trail');
          button.classList.remove('calendar-trail');button.classList.add('selected');button.setAttribute('aria-pressed','true');
        }
        $('calendar-days').querySelector('.selected')?.focus({preventScroll:true});
      });button.addEventListener('animationend',()=>button.classList.remove('calendar-trail'));days.append(button);
    }
  }
  $('open-calendar').addEventListener('click',()=>{pendingDate=new Date(viewDate.getFullYear(),viewDate.getMonth(),viewDate.getDate());calendarMonth=new Date(viewDate.getFullYear(),viewDate.getMonth(),1);drawCalendar();motionBusy(true);calendar.showModal();$('close-calendar').focus({preventScroll:true});});
  $('close-calendar').addEventListener('click',()=>calendar.close());
  calendar.addEventListener('close',()=>{motionBusy(false);$('open-calendar').focus({preventScroll:true});});
  $('calendar-month').addEventListener('change',()=>{calendarMonth=new Date(calendarMonth.getFullYear(),Number($('calendar-month').value),1);drawCalendar();});
  $('calendar-year').addEventListener('change',()=>{calendarMonth=new Date(Number($('calendar-year').value),calendarMonth.getMonth(),1);drawCalendar();});
  $('previous-month').addEventListener('click',()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()-1,1);drawCalendar();});
  $('next-month').addEventListener('click',()=>{calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,1);drawCalendar();});
  $('calendar-confirm').addEventListener('click',()=>{showDate(pendingDate);calendar.close();});
  render();setInterval(updateNow,30000);
  let fitFrame; new ResizeObserver(()=>{cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(()=>{if(!editor.open){if(swipeMotion)abortSwipe();else render();}});}).observe(scroller);
  if(!window.ritmNative&&'serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
})();
