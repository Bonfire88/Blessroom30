(function(root){
  function nextLesson(lessons,name,now=new Date()){
    const candidates=lessons.filter(l=>l.name===name).map(l=>{
      const date=new Date(now.getFullYear(),now.getMonth(),now.getDate());
      date.setDate(date.getDate()+(l.day-(now.getDay()+6)%7+7)%7);
      date.setHours(Math.floor(l.start/60),l.start%60,0,0);
      if(date<=now)date.setDate(date.getDate()+7);
      return {lessonId:l.id,date:date.toISOString()};
    });
    return candidates.sort((a,b)=>new Date(a.date)-new Date(b.date))[0]||null;
  }
  function reminderDate(value){const d=new Date(value);d.setDate(d.getDate()-2);return d;}
  function pageMarks(count){const marks=[];for(let i=1;i<=10;i++){const page=Math.max(1,Math.round(count*i/10));if(!marks.some(m=>m.page===page))marks.push({page,percent:i*10});}return marks;}
  function importSchedule(text){
    const data=JSON.parse(text);const list=Array.isArray(data)?data:data?.format==='blessroom.schedule'&&data.version===1?data.lessons:null;
    if(!Array.isArray(list)||list.length>500)throw new Error('Это не файл расписания Blessroom.');
    const rules=typeof module!=='undefined'?require('./schedule.js'):root.Schedule;
    const clean=rules.read(JSON.stringify(list));if(clean.length!==list.length)throw new Error('В файле есть некорректные или пересекающиеся уроки.');return clean;
  }
  const defaultReminders={leadEnabled:true,leadValue:2,leadUnit:'day',repeatEnabled:false,repeatValue:1,repeatUnit:'day',quietLessons:false};
  function reminderSettings(value={}){return {leadEnabled:value.leadEnabled!==false,leadValue:Math.max(1,Math.min(30,Math.round(Number(value.leadValue)||2))),leadUnit:value.leadUnit==='hour'?'hour':'day',repeatEnabled:value.repeatEnabled===true,repeatValue:Math.max(1,Math.min(168,Math.round(Number(value.repeatValue)||1))),repeatUnit:value.repeatUnit==='hour'?'hour':'day',quietLessons:value.quietLessons===true,customText:typeof value.customText==='string'?value.customText.slice(0,1000):''};}
  function splitLinks(value){
    const links=[],seen=new Set();const text=String(value||'').replace(/(?:https?:\/\/|www\.)[^\s<>"']+/gi,raw=>{let value=raw.replace(/[.,!?;:»]+$/u,'');while(value.endsWith(')')&&(value.match(/\)/g)||[]).length>(value.match(/\(/g)||[]).length)value=value.slice(0,-1);try{const url=new URL(/^www\./i.test(value)?'https://'+value:value);if(!['http:','https:'].includes(url.protocol))return raw;if(!seen.has(url.href)){seen.add(url.href);links.push({url:url.href,label:value});}return raw.slice(value.length);}catch{return raw;}}).replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();return {text,links};
  }
  function notificationPlan(homework,lessons,options,now=new Date(),limit=60){
    const p=reminderSettings(options),requests=[],seen=new Set();
    function advance(date,value,unit){const next=new Date(date);if(unit==='day')next.setDate(next.getDate()+value);else next.setHours(next.getHours()+value);return next;}
    function outsideClass(value){let date=new Date(value);if(!p.quietLessons)return date;for(let i=0;i<lessons.length+1;i++){const minute=date.getHours()*60+date.getMinutes(),day=(date.getDay()+6)%7,l=lessons.find(l=>l.day===day&&l.start<=minute&&minute<l.end);if(!l)return date;date.setHours(Math.floor(l.end/60),l.end%60,0,0);}return date;}
    for(const h of homework){if(h.done)continue;const due=new Date(h.date);if(!Number.isFinite(+due)||due<=now)continue;const first=p.leadEnabled?advance(due,-p.leadValue,p.leadUnit):due,lateToken=`${h.id}:${h.date}:${p.leadEnabled?p.leadValue+p.leadUnit:'start'}:late`;
      function add(date,immediate=false){const fire=outsideClass(date);if(fire>due||fire<=now)return;const token=immediate?lateToken:`${h.id}:${h.date}:${fire.toISOString()}`;if(seen.has(token))return;seen.add(token);requests.push({id:token,date:fire.toISOString(),title:'Blessroom',body:p.customText.trim()||h.subject+', '+(h.text||'Открой задание и вложения'),immediate,token,lateToken});}
      if(first<=now)add(new Date(+now+1500),true);else add(first);
      if(p.repeatEnabled){let fire=advance(first,p.repeatValue,p.repeatUnit);let guard=0;while(fire<=now&&guard++<1000)fire=advance(fire,p.repeatValue,p.repeatUnit);for(let i=0;fire<=due&&i<1000;i++,fire=advance(fire,p.repeatValue,p.repeatUnit))add(fire);}
    }
    return requests.sort((a,b)=>new Date(a.date)-new Date(b.date)).slice(0,limit);
  }
  function readGrades(value,strict=false){
    if(!Array.isArray(value)){if(strict&&value!==undefined)throw new Error('Некорректный журнал оценок.');return [];}
    const result=[],ids=new Set(),dates=new Set();
    for(const g of value){const date=typeof g?.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(g.date)?new Date(g.date+'T12:00:00'):null,key=g?.lessonId+':'+g?.date;
      const valid=g&&typeof g.id==='string'&&g.id.length>0&&g.id.length<180&&typeof g.lessonId==='string'&&g.lessonId.length>0&&g.lessonId.length<100&&typeof g.subject==='string'&&g.subject.trim().length>0&&g.subject.length<=80&&typeof g.value==='string'&&g.value.trim().length>0&&g.value.length<=12&&Number.isInteger(g.start)&&g.start>=0&&g.start<1440&&date&&Number.isFinite(+date)&&date.getFullYear()===Number(g.date.slice(0,4))&&date.getMonth()+1===Number(g.date.slice(5,7))&&date.getDate()===Number(g.date.slice(8,10))&&!ids.has(g.id)&&!dates.has(key)&&result.length<10000;
      if(!valid||g.comment!==undefined&&(typeof g.comment!=='string'||g.comment.length>2000)){if(strict)throw new Error('В журнале есть некорректная оценка.');continue;}ids.add(g.id);dates.add(key);result.push({id:g.id,lessonId:g.lessonId,subject:g.subject.trim(),date:g.date,start:g.start,value:g.value.trim(),...(g.comment?{comment:g.comment}:{})});
    }return result;
  }
  function gradeScore(value){const text=String(value??'').trim().replace(',','.');if(!text)return null;const score=Number(text);return Number.isFinite(score)&&score>=0&&score<=100?score:null;}
  function gradeBand(value){const score=gradeScore(value);return score===null?'unscored':score>=90?'high':score>=70?'mid':'low';}
  const api={nextLesson,reminderDate,pageMarks,importSchedule,defaultReminders,reminderSettings,splitLinks,notificationPlan,readGrades,gradeScore,gradeBand};
  if(typeof module!=='undefined')module.exports=api;else root.StudyRules=api;
})(typeof window==='undefined'?globalThis:window);
