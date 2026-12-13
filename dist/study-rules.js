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
  const api={nextLesson,reminderDate};
  if(typeof module!=='undefined')module.exports=api;else root.StudyRules=api;
})(typeof window==='undefined'?globalThis:window);
