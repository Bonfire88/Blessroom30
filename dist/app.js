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
  let lessons=[],storageAvailable=true,editing=null,selectedDay=0,opener=null,undoItem=null,toastTimer,hold=null,suppressClickUntil=0,lastDate='',menuMode='edit',selectedColor=0;
  try{lessons=read(window.ritmNative?window.ritmNative.getSchedule():localStorage.getItem(KEY));}catch{storageAvailable=false;}
  let hour=76,viewDate=new Date(),calendarMonth=new Date(),pendingDate=new Date();
  function dateLabel(date,month=true){return date.toLocaleDateString('ru-RU',month?{day:'numeric',month:'long'}:{day:'numeric'});}
  function persist(next){try{const json=JSON.stringify(next);if(window.ritmNative)window.ritmNative.saveSchedule(json);else localStorage.setItem(KEY,json);storageAvailable=true;}catch{storageAvailable=false;}lessons=next;if(!storageAvailable)showToast('Память недоступна. Изменения сохранятся до закрытия.');}
  function newId(){if(crypto.randomUUID)return crypto.randomUUID();const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;return Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('');}
  function element(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
  function motionBusy(busy){document.dispatchEvent(new CustomEvent('blessroom-motion',{detail:busy}));}
  const exportError=()=>showToast('Не удалось экспортировать расписание. Попробуй ещё раз.');
  window.addEventListener('blessroom-export-error',exportError);
  $('export-schedule').addEventListener('click',()=>{
    try{
      const {filename,json}=Schedule.exportSchedule(lessons);
      if(window.ritmNative?.exportSchedule){window.ritmNative.exportSchedule(filename,json);return;}
      const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
      const link=element('a');link.href=url;link.download=filename;
      try{document.body.append(link);link.click();}
      finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
    }catch{exportError();}
  });
  function haptic(){if(window.ritmNative?.haptic)window.ritmNative.haptic();else navigator.vibrate?.(15);}
  function tone(name){let n=0;for(const char of name.toLowerCase())n=(n*31+char.charCodeAt(0))>>>0;return n%5;}
  function render(){
    cancelHold();const scrollTop=scroller.scrollTop,scrollLeft=scroller.scrollLeft;
    const today=new Date();lastDate=today.toDateString();
    $('week-range').textContent=viewDate.toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
    const shownDay=weekday(viewDate),isToday=dateKey(viewDate)===dateKey(today);
    grid.classList.add('single-day');
    const range=bounds(lessons.filter(l=>l.day===weekday(viewDate))); const headerHeight=innerWidth<=600?46:62; const height=Math.max(120,scroller.clientHeight-headerHeight); hour=height*60/(range.end-range.start);
    grid.style.setProperty('--track-height',`${height}px`);grid.style.setProperty('--hour',`${hour}px`);grid.replaceChildren();
    const corner=element('div','corner');corner.innerHTML='<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg>';grid.append(corner);
    const head=element('div',`day-header${isToday?' today':''}${shownDay===6?' weekend':''}`);
    head.append(element('span','day-name',fullDays[shownDay]+(isToday?',':'')));if(isToday)head.append(element('span','today-label','сегодня'));head.setAttribute('aria-label',`${fullDays[shownDay]}, ${dateLabel(viewDate)}`);grid.append(head);
    const axis=element('div','time-axis');axis.setAttribute('aria-hidden','true');for(let minute=range.start;minute<range.end-15;minute+=60){const label=element('span','time-label',time(minute));label.style.top=`${(minute-range.start)/60*hour}px`;axis.append(label);}const lastLabel=element('span','time-label',time(range.end));lastLabel.style.top=`${height}px`;axis.append(lastLabel);grid.append(axis);
    for(const day of [shownDay]){
      const track=element('div',`day-track${isToday?' today':''}${day===6?' weekend':''}`);track.dataset.day=day;track.tabIndex=0;track.setAttribute('role','group');track.setAttribute('aria-label',`${fullDays[day]}. Нажми Enter, чтобы добавить занятие.`);
      track.addEventListener('click',event=>{if(event.target.closest('.lesson')||Date.now()<suppressClickUntil)return;const y=event.clientY-track.getBoundingClientRect().top;openEditor(day,Math.min(1380,Math.max(0,Math.round((range.start+y/hour*60)/15)*15)),null,track);});
      track.addEventListener('keydown',event=>{if(event.target!==track)return;if(event.key==='Enter'||event.key===' '){event.preventDefault();openEditor(day,540,null,track);}});
      const items=lessons.filter(item=>item.day===day).sort((a,b)=>a.start-b.start);
      for(const item of items){
        const size=(item.end-item.start)/60*hour;
        const card=element('button',`lesson${size<24?' tiny':size<45?' compact':''}`);card.type='button';card.dataset.id=item.id;card.dataset.tone=item.color??tone(item.name);card.style.top=`${(item.start-range.start)/60*hour+2}px`;card.style.height=`${Math.max(6,size-4)}px`;card.style.minHeight='0';card.setAttribute('aria-label',`${item.name}, ${time(item.start)}–${time(item.end)}. Удерживай для меню действий.`);
        const timeText=element('span','lesson-time',`${time(item.start)} — ${time(item.end)}`),nameText=element('span','lesson-name',item.name);card.append(nameText,timeText);
        card.addEventListener('click',event=>{event.stopPropagation();if(Date.now()<suppressClickUntil)return;});
        card.addEventListener('pointerdown',event=>{if(event.button!==0)return;cancelHold();hold={card,item,x:event.clientX,y:event.clientY,pointer:event.pointerId,timer:setTimeout(()=>openActions(item,card),650)};});
        card.addEventListener('contextmenu',event=>event.preventDefault());
        card.addEventListener('keydown',event=>{if(['Delete','Backspace','Enter',' '].includes(event.key)){event.preventDefault();openActions(item,card);}});
        track.append(card);
      }
      grid.append(track);
    }
    updateNow();scroller.scrollTop=scrollTop;scroller.scrollLeft=scrollLeft;
  }
  function updateNow(){grid.querySelectorAll('.now-line').forEach(el=>el.remove());const date=new Date();if(date.toDateString()!==lastDate){if(viewDate.toDateString()===lastDate)viewDate=date;render();return;}if(dateKey(viewDate)!==dateKey(date))return;const range=bounds(lessons.filter(l=>l.day===weekday(viewDate))),minute=date.getHours()*60+date.getMinutes();if(minute<range.start||minute>range.end)return;const track=grid.querySelector(`.day-track[data-day="${(date.getDay()+6)%7}"]`);const line=element('div','now-line');line.style.top=`${(minute-range.start)/60*hour}px`;line.setAttribute('aria-hidden','true');track?.append(line);}
  function cancelHold(){if(!hold)return;clearTimeout(hold.timer);hold=null;}
  document.addEventListener('pointermove',event=>{if(hold&&Math.hypot(event.clientX-hold.x,event.clientY-hold.y)>8)cancelHold();},{passive:true});
  document.addEventListener('pointerup',cancelHold);document.addEventListener('pointercancel',cancelHold);scroller.addEventListener('scroll',cancelHold,{passive:true});document.addEventListener('visibilitychange',()=>{cancelHold();if(!document.hidden)updateNow();});window.addEventListener('blur',cancelHold);
  function removeLesson(item){cancelHold();suppressClickUntil=Date.now()+700;undoItem=item;persist(lessons.filter(lesson=>lesson.id!==item.id));render();navigator.vibrate?.(25);showToast('Ячейка очищена',true);const track=grid.querySelector(`.day-track[data-day="${item.day}"]`);track?.focus({preventScroll:true});}
  function openEditor(day,minute,item,source){
    cancelHold();setMode('edit');opener=source;editing=item?.id??null;selectedDay=day;error.textContent='';subject.removeAttribute('aria-invalid');start.removeAttribute('aria-invalid');end.removeAttribute('aria-invalid');
    $('editor-day').textContent=fullDays[day];$('editor-title').textContent=item?'Твоё занятие':'Новое занятие';$('save-lesson').firstChild.textContent=item?'Сохранить изменения':'Добавить в расписание ';$('save-lesson').lastElementChild.hidden=Boolean(item);
    subject.value=item?.name??'';start.value=time(item?.start??minute);
    selectedColor=item?.color??(item?tone(item.name):0);updateColors();
    const next=lessons.filter(l=>l.day===day&&l.start>minute).sort((a,b)=>a.start-b.start)[0];
    end.value=time(item?.end??Math.min(minute+95,next?.start??1439,1439));
    updateDuration();document.body.style.overflow='hidden';motionBusy(true);editor.showModal();
    // Keep the time controls visible on phones instead of opening the keyboard immediately.
    if(matchMedia('(max-width:600px)').matches)$('editor-title').focus({preventScroll:true});else subject.focus();
  }
  function setMode(mode){menuMode=mode;$('lesson-fields').hidden=mode!=='edit';$('lesson-actions').hidden=mode==='edit';$('action-list').hidden=mode!=='actions';$('move-days').hidden=mode!=='move';$('delete-confirm').hidden=mode!=='delete';$('action-error').textContent='';}
  function currentLesson(){return lessons.find(item=>item.id===editing);}
  function openActions(item,source){
    suppressClickUntil=Date.now()+700;openEditor(item.day,item.start,item,source);setMode('actions');
    $('editor-title').textContent=item.name;$('editor-day').textContent=`${fullDays[item.day]} · ${time(item.start)}–${time(item.end)}`;
    $('editor-title').focus({preventScroll:true});haptic();
  }
  $('action-edit').addEventListener('click',()=>{const item=currentLesson();if(!item){closeEditor();return;}setMode('edit');$('editor-title').textContent='Твоё занятие';$('editor-day').textContent=fullDays[item.day];$('editor-title').focus({preventScroll:true});});
  $('action-delete').addEventListener('click',()=>{if(!currentLesson())return;setMode('delete');$('editor-title').textContent='Удалить занятие?';$('delete-no').focus({preventScroll:true});});
  $('delete-no').addEventListener('click',()=>{const item=currentLesson();if(item){setMode('actions');$('editor-title').textContent=item.name;$('action-delete').focus({preventScroll:true});}});
  $('delete-yes').addEventListener('click',()=>{const item=currentLesson();if(menuMode!=='delete'||!item)return;removeLesson(item);closeEditor();});
  $('action-move').addEventListener('click',()=>{
    const item=currentLesson();if(!item){closeEditor();return;}
    setMode('move');$('editor-title').textContent='Перенести занятие';$('move-days').replaceChildren();
    fullDays.forEach((name,day)=>{const button=element('button','move-day',name);button.type='button';button.disabled=day===item.day;
      button.addEventListener('click',()=>{const current=currentLesson();if(!current){closeEditor();return;}const moved={...current,day};const problem=validate(moved,lessons);if(problem){$('action-error').textContent=problem;return;}persist(lessons.map(l=>l.id===moved.id?moved:l));selectedDay=day;viewDate=shiftDate(viewDate,day-weekday(viewDate));render();closeEditor();showToast(`Перенесено: ${fullDays[day].toLowerCase()}`);});$('move-days').append(button);});
  });
  let closing=false,drag=null;
  function closeEditor(){
    if(closing||!editor.open)return;closing=true;
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:160;
    const exit=editor.animate([{transform:editor.style.transform||'translate3d(0,0,0)'},{transform:'translate3d(0,105%,0)'}],{duration,easing:'cubic-bezier(.3,0,.7,1)',fill:'forwards'});
    exit.finished.catch(()=>{}).then(()=>{editor.close();exit.cancel();editor.style.transform='';closing=false;motionBusy(false);});
  }
  editor.addEventListener('cancel',event=>{event.preventDefault();closeEditor();});
  const handle=editor;
  handle.addEventListener('pointerdown',event=>{if(closing||event.button!==0||event.target.closest('button,input,label,select,textarea')||!event.target.closest('.sheet-top')&&event.clientY>editor.getBoundingClientRect().top+28)return;drag={id:event.pointerId,y:event.clientY,t:performance.now(),distance:0};handle.setPointerCapture(event.pointerId);editor.classList.add('dragging');event.preventDefault();});
  handle.addEventListener('pointermove',event=>{if(!drag||drag.id!==event.pointerId)return;drag.distance=Math.max(0,event.clientY-drag.y);editor.style.transform=`translateY(${drag.distance}px)`;});
  function endDrag(event){if(!drag||drag.id!==event.pointerId)return;const d=drag;drag=null;editor.classList.remove('dragging');if(event.type!=='pointercancel'&&(d.distance>60||(d.distance>12&&d.distance/(performance.now()-d.t)>.45))){closeEditor();}else{editor.animate([{transform:editor.style.transform||'translateY(0)'},{transform:'translateY(0)'}],{duration:140,easing:'ease-out'});editor.style.transform='';}}
  handle.addEventListener('pointerup',endDrag);handle.addEventListener('pointercancel',endDrag);
  $('close-editor').addEventListener('click',closeEditor);
  editor.addEventListener('close',()=>{document.body.style.overflow='';const target=editing?grid.querySelector(`.lesson[data-id="${editing}"]`):grid.querySelector(`.day-track[data-day="${selectedDay}"]`);(target??(opener?.isConnected?opener:null))?.focus({preventScroll:true});});
  let backdropStart=false;editor.addEventListener('pointerdown',event=>{backdropStart=event.target===editor&&outsideDialog(event);});editor.addEventListener('click',event=>{if(backdropStart&&event.target===editor&&outsideDialog(event))closeEditor();backdropStart=false;});
  function outsideDialog(event){const r=editor.getBoundingClientRect();return event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom;}
  function updateColors(){document.querySelectorAll('[data-color]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.color)===selectedColor)));}
  document.querySelectorAll('[data-color]').forEach(button=>button.addEventListener('click',()=>{selectedColor=Number(button.dataset.color);updateColors();}));
  function updateDuration(){const duration=toMinutes(end.value)-toMinutes(start.value);document.querySelectorAll('[data-duration]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.duration)===duration)));}
  document.querySelectorAll('[data-duration]').forEach(button=>button.addEventListener('click',()=>{const minute=toMinutes(start.value);if(!Number.isFinite(minute))return;end.value=time(Math.min(1439,minute+Number(button.dataset.duration)));error.textContent='';updateDuration();}));
  start.addEventListener('change',()=>{error.textContent='';if(toMinutes(end.value)<=toMinutes(start.value))end.value=time(Math.min(1439,toMinutes(start.value)+95));updateDuration();});end.addEventListener('input',()=>{error.textContent='';updateDuration();});subject.addEventListener('input',()=>{error.textContent='';subject.removeAttribute('aria-invalid');});
  form.addEventListener('submit',event=>{
    event.preventDefault();if(menuMode!=='edit')return;const item={id:editing??newId(),day:selectedDay,name:subject.value.trim(),start:toMinutes(start.value),end:toMinutes(end.value),color:selectedColor};
    const problem=validate(item,lessons);if(problem){error.textContent=problem;const field=!item.name?subject:!Number.isFinite(item.start)?start:end;field.setAttribute('aria-invalid','true');field.focus();return;}
    const existing=Boolean(editing);persist([...lessons.filter(l=>l.id!==item.id),item]);editing=item.id;render();closeEditor();if(storageAvailable)showToast(existing?'Изменения сохранены':'Занятие добавлено');
  });
  function showToast(message,canUndo=false){clearTimeout(toastTimer);$('toast-text').textContent=message;$('undo').hidden=!canUndo;$('toast').classList.add('visible');toastTimer=setTimeout(()=>{$('toast').classList.remove('visible');undoItem=null;},canUndo?9000:4500);}
  $('undo').addEventListener('click',()=>{if(!undoItem)return;const problem=validate(undoItem,lessons);if(problem){showToast('Не удалось вернуть: это время уже занято.');return;}const id=undoItem.id;persist([...lessons,undoItem]);undoItem=null;render();$('toast').classList.remove('visible');clearTimeout(toastTimer);grid.querySelector(`.lesson[data-id="${id}"]`)?.focus({preventScroll:true});});
  window.addEventListener('storage',event=>{if(event.key!==KEY)return;lessons=read(event.newValue);undoItem=null;render();showToast('Расписание обновлено в другой вкладке');});
  const calendar=$('calendar'),swipeSurface=document.documentElement;
  function showDate(date){viewDate=new Date(date.getFullYear(),date.getMonth(),date.getDate());render();}
  // Horizontal gestures switch days; vertical movement remains available to the browser.
  let daySwipe=null,dayTransition=false;
  const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  async function changeDay(direction){
    if(dayTransition||editor.open||calendar.open)return;
    dayTransition=true;cancelHold();suppressClickUntil=Date.now()+260;motionBusy(true);
    const outgoing=grid.cloneNode(true);outgoing.removeAttribute('id');outgoing.classList.add('day-snapshot');outgoing.setAttribute('aria-hidden','true');outgoing.inert=true;
    scroller.append(outgoing);showDate(shiftDate(viewDate,direction));
    const width=scroller.clientWidth,options={duration:reducedMotion()?0:180,easing:'cubic-bezier(.2,.75,.3,1)',fill:'both'};
    const oldAnimation=outgoing.animate([{transform:'translate3d(0,0,0)'},{transform:`translate3d(${-direction*width}px,0,0)`}],options);
    const newAnimation=grid.animate([{transform:`translate3d(${direction*width}px,0,0)`},{transform:'translate3d(0,0,0)'}],options);
    await Promise.all([oldAnimation.finished.catch(()=>{}),newAnimation.finished.catch(()=>{})]);
    outgoing.remove();oldAnimation.cancel();newAnimation.cancel();dayTransition=false;motionBusy(false);
  }
  swipeSurface.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||dayTransition||editor.open||calendar.open)return;
    daySwipe={id:event.pointerId,x:event.clientX,y:event.clientY,t:performance.now(),dx:0,dy:0,active:false};
  });
  swipeSurface.addEventListener('pointermove',event=>{
    const s=daySwipe;if(!s||s.id!==event.pointerId)return;
    s.dx=event.clientX-s.x;s.dy=event.clientY-s.y;
    if(!s.active){
      if(Math.abs(s.dy)>12&&Math.abs(s.dy)>=Math.abs(s.dx)){daySwipe=null;return;}
      if(Math.abs(s.dx)<12||Math.abs(s.dx)<Math.abs(s.dy)*1.4)return;
      s.active=true;cancelHold();swipeSurface.setPointerCapture(event.pointerId);
    }
    suppressClickUntil=Date.now()+260;
  });
  function endDaySwipe(event){
    const s=daySwipe;if(!s||s.id!==event.pointerId)return;daySwipe=null;
    if(!s.active)return;
    if(swipeSurface.hasPointerCapture(event.pointerId))swipeSurface.releasePointerCapture(event.pointerId);
    suppressClickUntil=Date.now()+260;
    const distance=Math.abs(s.dx),elapsed=Math.max(1,performance.now()-s.t);
    if(event.type!=='pointercancel'&&(distance>=Math.max(44,Math.min(80,innerWidth*.18))||distance>=28&&distance/elapsed>.5))changeDay(s.dx<0?1:-1);
  }
  swipeSurface.addEventListener('pointerup',endDaySwipe);swipeSurface.addEventListener('pointercancel',endDaySwipe);
  swipeSurface.addEventListener('click',event=>{if(!editor.open&&!calendar.open&&(dayTransition||Date.now()<suppressClickUntil)){event.preventDefault();event.stopPropagation();}},true);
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
  let fitFrame; new ResizeObserver(()=>{cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(()=>{if(!editor.open)render();});}).observe(scroller);
  if(!window.ritmNative&&'serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
})();
