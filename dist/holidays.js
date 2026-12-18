(function(root){
  'use strict';
  // Kazakhstan: https://www.gov.kz/article/33969?lang=ru
  // Fixed holidays recur. Transfer dates and Kurban Ait below are confirmed for
  // 2026 only; they must not silently recur in subsequent calendar years.
  // January 3–4 are included as New Year rest days by the user's instruction.
  const annual={
    '1-1':'Новый год','1-2':'Новый год',
    '1-3':'Новогодние выходные','1-4':'Новогодние выходные',
    '1-7':'Православное Рождество',
    '3-8':'Международный женский день',
    '3-21':'Наурыз мейрамы','3-22':'Наурыз мейрамы','3-23':'Наурыз мейрамы',
    '5-1':'Праздник единства народа Казахстана',
    '5-7':'День защитника Отечества','5-9':'День Победы',
    '7-6':'День Столицы','10-25':'День Республики','12-16':'День Независимости'
  };
  const special2026={
    '3-9':'Международный женский день, перенесённый выходной',
    '3-24':'Наурыз мейрамы, перенесённый выходной',
    '3-25':'Наурыз мейрамы, перенесённый выходной',
    '5-11':'День Победы, перенесённый выходной',
    '5-27':'Курбан айт',
    '10-26':'День Республики, перенесённый выходной'
  };
  function info(date){
    if(!(date instanceof Date)||!Number.isFinite(date.getTime()))return null;
    const key=(date.getMonth()+1)+'-'+date.getDate();
    const name=annual[key]||(date.getFullYear()===2026?special2026[key]:null);
    return name?{name}:null;
  }
  const api={info};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.Holidays=api;
})(typeof window==='undefined'?globalThis:window);
