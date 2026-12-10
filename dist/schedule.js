/* Shared, side-effect-free scheduling rules, also verified with node:test. */
(function(root){
  const toMinutes = value => /^\d{2}:\d{2}$/.test(value) ? Number(value.slice(0,2))*60+Number(value.slice(3)) : NaN;
  const time = value => `${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;
  function validLesson(item){return item && typeof item.id==='string' && item.id.length<100 && Number.isInteger(item.day)&&item.day>=0&&item.day<7&&typeof item.name==='string'&&item.name.trim().length>0&&item.name.length<=80&&Number.isInteger(item.start)&&Number.isInteger(item.end)&&item.start>=0&&item.end<=1439&&item.end>item.start;}
  function validate(candidate,lessons){
    if(!candidate.name.trim())return 'Напиши название занятия.';
    if(candidate.name.trim().length>80)return 'Название должно быть не длиннее 80 символов.';
    if(!Number.isInteger(candidate.start)||!Number.isInteger(candidate.end)||candidate.start<0||candidate.end>1439)return 'Укажи время начала и окончания.';
    if(candidate.end<=candidate.start)return 'Занятие должно заканчиваться позже, чем начинается.';
    const collision=lessons.find(item=>item.day===candidate.day&&item.id!==candidate.id&&candidate.start<item.end&&candidate.end>item.start);
    return collision ? `В это время уже есть «${collision.name}» (${time(collision.start)}–${time(collision.end)}).` : '';
  }
  function bounds(lessons){return {start:Math.min(480,...lessons.map(l=>Math.floor(l.start/60)*60)),end:Math.max(1145,...lessons.map(l=>l.end))};}
  function read(value){
    try{const items=JSON.parse(value);if(!Array.isArray(items))return [];const safe=[];for(const item of items.slice(0,500)){if(validLesson(item)&&!safe.some(l=>l.id===item.id)&&!validate(item,safe))safe.push({id:item.id,day:item.day,name:item.name.trim(),start:item.start,end:item.end,...(Number.isInteger(item.color)&&item.color>=0&&item.color<5?{color:item.color}:{})});}return safe;}catch{return [];}
  }
  const weekday = date => (date.getDay()+6)%7;
  const shiftDate = (date,days) => new Date(date.getFullYear(),date.getMonth(),date.getDate()+days);
  const dateKey = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  function exportSchedule(lessons,now=new Date()){
    const snapshot={format:'blessroom.schedule',version:1,exportedAt:now.toISOString(),lessons};
    return {filename:`Blessroom-${dateKey(now)}.json`,json:JSON.stringify(snapshot,null,2)+'\n'};
  }
  const api={weekday,shiftDate,dateKey,toMinutes,time,validLesson,validate,bounds,read,exportSchedule};
  if(typeof module!=='undefined')module.exports=api;else root.Schedule=api;
})(typeof window==='undefined'?globalThis:window);
