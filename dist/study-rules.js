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
  const api={nextLesson,reminderDate,pageMarks,importSchedule};
  if(typeof module!=='undefined')module.exports=api;else root.StudyRules=api;
})(typeof window==='undefined'?globalThis:window);
