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
  function geometry(items,start,end,available){
    const ordered=[...items].sort((a,b)=>a.start-b.start),segments=[];let minute=start;
    for(const item of ordered){if(item.start>minute)segments.push({start:minute,end:item.start,lesson:false});segments.push({start:item.start,end:item.end,lesson:true});minute=item.end;}
    if(minute<end)segments.push({start:minute,end,lesson:false});
    const target=Math.max(available,items.length*48+(end-start)*.08),size=scale=>segments.reduce((sum,s)=>sum+Math.max(s.lesson?48:0,(s.end-s.start)*scale),0);
    let low=0,high=target/Math.max(1,end-start);for(let i=0;i<40;i++){const mid=(low+high)/2;if(size(mid)>target)high=mid;else low=mid;}
    let height=0;for(const s of segments){s.y=height;s.height=Math.max(s.lesson?48:0,(s.end-s.start)*low);height+=s.height;}
    const y=minute=>{const s=segments.find(s=>minute<=s.end)||segments.at(-1);return s?s.y+Math.max(0,Math.min(1,(minute-s.start)/(s.end-s.start)))*s.height:0;};
    const at=position=>{const s=segments.find(s=>position<=s.y+s.height)||segments.at(-1);return s?s.start+Math.max(0,Math.min(1,(position-s.y)/Math.max(.001,s.height)))*(s.end-s.start):start;};
    return {height,y,at};
  }
  function exportSchedule(lessons,now=new Date()){return {filename:`Blessroom-${dateKey(now)}.json`,json:JSON.stringify({format:'blessroom.schedule',version:1,exportedAt:now.toISOString(),lessons},null,2)+'\n'};}
  const api={weekday,shiftDate,dateKey,toMinutes,time,validLesson,validate,bounds,read,geometry,exportSchedule};
  if(typeof module!=='undefined')module.exports=api;else root.Schedule=api;
})(typeof window==='undefined'?globalThis:window);
