(() => {
  'use strict';
  const {toMinutes,time,validate,bounds,read}=Schedule;
  const KEY='ritm.schedule.v1';
  const fullDays=['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'];
  const shortDays=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  const $=id=>document.getElementById(id);
  const grid=$('week-grid'),scroller=$('schedule-scroll'),editor=$('editor'),form=$('lesson-form');
  const subject=$('subject'),start=$('start'),end=$('end'),error=$('form-error');
  let lessons=[],storageAvailable=true,editing=null,selectedDay=0,opener=null,undoItem=null,toastTimer,hold=null,suppressClickUntil=0,lastDate='',menuMode='edit';
  try{lessons=read(window.ritmNative?window.ritmNative.getSchedule():localStorage.getItem(KEY));}catch{storageAvailable=false;}
  let hour=76;
  function weekDates(){const today=new Date();const monday=new Date(today.getFullYear(),today.getMonth(),today.getDate()-((today.getDay()+6)%7));return Array.from({length:7},(_,i)=>new Date(monday.getFullYear(),monday.getMonth(),monday.getDate()+i));}
  function dateLabel(date,month=true){return date.toLocaleDateString('ru-RU',month?{day:'numeric',month:'long'}:{day:'numeric'});}
  function persist(next){try{const json=JSON.stringify(next);if(window.ritmNative)window.ritmNative.saveSchedule(json);else localStorage.setItem(KEY,json);storageAvailable=true;}catch{storageAvailable=false;}lessons=next;if(!storageAvailable)showToast('Память недоступна. Изменения сохранятся до закрытия.');}
  function newId(){if(crypto.randomUUID)return crypto.randomUUID();const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;return Array.from(bytes,(b,i)=>([4,6,8,10].includes(i)?'-':'')+b.toString(16).padStart(2,'0')).join('');}
  function element(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
  function tone(name){let n=0;for(const char of name.toLowerCase())n=(n*31+char.charCodeAt(0))>>>0;return n%5;}
  function render(){
    cancelHold();const scrollTop=scroller.scrollTop,scrollLeft=scroller.scrollLeft;
    const dates=weekDates(),today=new Date(),todayIndex=(today.getDay()+6)%7;lastDate=today.toDateString();
    const first=dates[0],last=dates[6];
    $('week-range').textContent=`${dateLabel(first,first.getMonth()!==last.getMonth())} — ${dateLabel(last)}`;
    const range=bounds(lessons); const headerHeight=innerWidth<=600?46:62; const height=Math.max(120,scroller.clientHeight-headerHeight); hour=height*60/(range.end-range.start);
    grid.style.setProperty('--track-height',`${height}px`);grid.style.setProperty('--hour',`${hour}px`);grid.replaceChildren();
    const corner=element('div','corner');corner.innerHTML='<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg>';grid.append(corner);
    dates.forEach((date,i)=>{const head=element('div',`day-header${i===todayIndex?' today':''}${i===6?' weekend':''}`);head.append(element('span','day-name',shortDays[i]),element('span','day-number',date.getDate()));head.setAttribute('aria-label',`${fullDays[i]}, ${dateLabel(date)}${i===todayIndex?', сегодня':''}`);grid.append(head);});
    const axis=element('div','time-axis');axis.setAttribute('aria-hidden','true');for(let minute=range.start;minute<range.end-15;minute+=60){const label=element('span','time-label',time(minute));label.style.top=`${(minute-range.start)/60*hour}px`;axis.append(label);}const lastLabel=element('span','time-label',time(range.end));lastLabel.style.top=`${height}px`;axis.append(lastLabel);grid.append(axis);
    for(let day=0;day<7;day++){
      const track=element('div',`day-track${day===todayIndex?' today':''}${day===6?' weekend':''}`);track.dataset.day=day;track.tabIndex=0;track.setAttribute('role','group');track.setAttribute('aria-label',`${fullDays[day]}. Нажми Enter, чтобы добавить занятие.`);
      track.addEventListener('click',event=>{if(event.target.closest('.lesson')||Date.now()<suppressClickUntil)return;const y=event.clientY-track.getBoundingClientRect().top;openEditor(day,Math.min(1380,Math.max(0,Math.round((range.start+y/hour*60)/15)*15)),null,track);});
      track.addEventListener('keydown',event=>{if(event.target!==track)return;if(event.key==='Enter'||event.key===' '){event.preventDefault();openEditor(day,540,null,track);}});
      const items=lessons.filter(item=>item.day===day).sort((a,b)=>a.start-b.start);
      for(const item of items){
        const size=(item.end-item.start)/60*hour;
        const card=element('button',`lesson${size<24?' tiny':size<45?' compact':''}`);card.type='button';card.dataset.id=item.id;card.dataset.tone=tone(item.name);card.style.top=`${(item.start-range.start)/60*hour+2}px`;card.style.height=`${Math.max(6,size-4)}px`;card.style.minHeight='0';card.setAttribute('aria-label',`${item.name}, ${time(item.start)}–${time(item.end)}. Нажми для изменения. Удерживай для меню действий.`);
        card.append(element('span','lesson-time',`${time(item.start)} — ${time(item.end)}`),element('span','lesson-name',item.name));
        card.addEventListener('click',event=>{event.stopPropagation();if(Date.now()<suppressClickUntil)return;openEditor(day,item.start,item,card);});
        card.addEventListener('pointerdown',event=>{if(event.button!==0)return;cancelHold();hold={card,item,x:event.clientX,y:event.clientY,pointer:event.pointerId,timer:setTimeout(()=>openActions(item,card),650)};card.classList.add('holding');});
        card.addEventListener('contextmenu',event=>event.preventDefault());
        card.addEventListener('keydown',event=>{if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();openActions(item,card);}});
        track.append(card);
      }
      grid.append(track);
    }
    updateNow();scroller.scrollTop=scrollTop;scroller.scrollLeft=scrollLeft;
  }
  function updateNow(){grid.querySelectorAll('.now-line').forEach(el=>el.remove());const date=new Date();if(date.toDateString()!==lastDate){render();return;}const range=bounds(lessons),minute=date.getHours()*60+date.getMinutes();if(minute<range.start||minute>range.end)return;const track=grid.querySelector(`.day-track[data-day="${(date.getDay()+6)%7}"]`);const line=element('div','now-line');line.style.top=`${(minute-range.start)/60*hour}px`;line.setAttribute('aria-hidden','true');track?.append(line);}
  function cancelHold(){if(!hold)return;clearTimeout(hold.timer);hold.card.classList.remove('holding');hold=null;}
  document.addEventListener('pointermove',event=>{if(hold&&Math.hypot(event.clientX-hold.x,event.clientY-hold.y)>8)cancelHold();},{passive:true});
  document.addEventListener('pointerup',cancelHold);document.addEventListener('pointercancel',cancelHold);scroller.addEventListener('scroll',cancelHold,{passive:true});document.addEventListener('visibilitychange',()=>{cancelHold();if(!document.hidden)updateNow();});window.addEventListener('blur',cancelHold);
  function removeLesson(item){cancelHold();suppressClickUntil=Date.now()+700;undoItem=item;persist(lessons.filter(lesson=>lesson.id!==item.id));render();navigator.vibrate?.(25);showToast('Ячейка очищена',true);const track=grid.querySelector(`.day-track[data-day="${item.day}"]`);track?.focus({preventScroll:true});}
  function openEditor(day,minute,item,source){
    cancelHold();setMode('edit');opener=source;editing=item?.id??null;selectedDay=day;error.textContent='';subject.removeAttribute('aria-invalid');start.removeAttribute('aria-invalid');end.removeAttribute('aria-invalid');
    $('editor-day').textContent=fullDays[day];$('editor-title').textContent=item?'Твоё занятие':'Новое занятие';$('save-lesson').firstChild.textContent=item?'Сохранить изменения':'Добавить в расписание ';$('save-lesson').lastElementChild.hidden=Boolean(item);
    subject.value=item?.name??'';start.value=time(item?.start??minute);
    const next=lessons.filter(l=>l.day===day&&l.start>minute).sort((a,b)=>a.start-b.start)[0];
    end.value=time(item?.end??Math.min(minute+95,next?.start??1439,1439));
    updateDuration();document.body.style.overflow='hidden';editor.showModal();
    // Keep the time controls visible on phones instead of opening the keyboard immediately.
    if(matchMedia('(max-width:600px)').matches)$('editor-title').focus({preventScroll:true});else subject.focus();
  }
  function setMode(mode){menuMode=mode;$('lesson-fields').hidden=mode!=='edit';$('lesson-actions').hidden=mode==='edit';$('action-list').hidden=mode==='move';$('move-days').hidden=mode!=='move';$('action-error').textContent='';}
  function currentLesson(){return lessons.find(item=>item.id===editing);}
  function openActions(item,source){
    suppressClickUntil=Date.now()+700;openEditor(item.day,item.start,item,source);setMode('actions');
    $('editor-title').textContent=item.name;$('editor-day').textContent=`${fullDays[item.day]} · ${time(item.start)}–${time(item.end)}`;
    $('editor-title').focus({preventScroll:true});navigator.vibrate?.(15);
  }
  $('action-edit').addEventListener('click',()=>{const item=currentLesson();if(!item){closeEditor();return;}setMode('edit');$('editor-title').textContent='Твоё занятие';$('editor-day').textContent=fullDays[item.day];$('editor-title').focus({preventScroll:true});});
  $('action-delete').addEventListener('click',()=>{const item=currentLesson();if(item)removeLesson(item);closeEditor();});
  $('action-move').addEventListener('click',()=>{
    const item=currentLesson();if(!item){closeEditor();return;}
    setMode('move');$('editor-title').textContent='Перенести занятие';$('move-days').replaceChildren();
    fullDays.forEach((name,day)=>{const button=element('button','move-day',name);button.type='button';button.disabled=day===item.day;
      button.addEventListener('click',()=>{const current=currentLesson();if(!current){closeEditor();return;}const moved={...current,day};const problem=validate(moved,lessons);if(problem){$('action-error').textContent=problem;return;}persist(lessons.map(l=>l.id===moved.id?moved:l));selectedDay=day;render();closeEditor();showToast(`Перенесено: ${fullDays[day].toLowerCase()}`);});$('move-days').append(button);});
  });
  let closing=false,drag=null;
  function closeEditor(){
    if(closing||!editor.open)return;closing=true;
    const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:160;
    editor.animate([{transform:editor.style.transform||'translateY(0)',opacity:1},{transform:'translateY(100%)',opacity:0}],{duration,easing:'cubic-bezier(.4,0,1,1)'}).finished.catch(()=>{}).then(()=>{editor.close();editor.style.transform='';closing=false;});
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
  function updateDuration(){const duration=toMinutes(end.value)-toMinutes(start.value);document.querySelectorAll('[data-duration]').forEach(button=>button.setAttribute('aria-pressed',String(Number(button.dataset.duration)===duration)));}
  document.querySelectorAll('[data-duration]').forEach(button=>button.addEventListener('click',()=>{const minute=toMinutes(start.value);if(!Number.isFinite(minute))return;end.value=time(Math.min(1439,minute+Number(button.dataset.duration)));error.textContent='';updateDuration();}));
  start.addEventListener('change',()=>{error.textContent='';if(toMinutes(end.value)<=toMinutes(start.value))end.value=time(Math.min(1439,toMinutes(start.value)+95));updateDuration();});end.addEventListener('input',()=>{error.textContent='';updateDuration();});subject.addEventListener('input',()=>{error.textContent='';subject.removeAttribute('aria-invalid');});
  form.addEventListener('submit',event=>{
    event.preventDefault();if(menuMode!=='edit')return;const item={id:editing??newId(),day:selectedDay,name:subject.value.trim(),start:toMinutes(start.value),end:toMinutes(end.value)};
    const problem=validate(item,lessons);if(problem){error.textContent=problem;const field=!item.name?subject:!Number.isFinite(item.start)?start:end;field.setAttribute('aria-invalid','true');field.focus();return;}
    const existing=Boolean(editing);persist([...lessons.filter(l=>l.id!==item.id),item]);editing=item.id;render();closeEditor();if(storageAvailable)showToast(existing?'Изменения сохранены':'Занятие добавлено');
  });
  function showToast(message,canUndo=false){clearTimeout(toastTimer);$('toast-text').textContent=message;$('undo').hidden=!canUndo;$('toast').classList.add('visible');toastTimer=setTimeout(()=>{$('toast').classList.remove('visible');undoItem=null;},canUndo?9000:4500);}
  $('undo').addEventListener('click',()=>{if(!undoItem)return;const problem=validate(undoItem,lessons);if(problem){showToast('Не удалось вернуть: это время уже занято.');return;}const id=undoItem.id;persist([...lessons,undoItem]);undoItem=null;render();$('toast').classList.remove('visible');clearTimeout(toastTimer);grid.querySelector(`.lesson[data-id="${id}"]`)?.focus({preventScroll:true});});
  window.addEventListener('storage',event=>{if(event.key!==KEY)return;lessons=read(event.newValue);undoItem=null;render();showToast('Расписание обновлено в другой вкладке');});
  render();setInterval(updateNow,30000);
  let fitFrame; new ResizeObserver(()=>{cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(()=>{if(!editor.open)render();});}).observe(scroller);
  if(!window.ritmNative&&'serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
})();
