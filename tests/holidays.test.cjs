const {test}=require('node:test');
const assert=require('node:assert/strict');
const {info}=require('../dist/holidays.js');

test('New Year rest includes January 1–4 and stops before January 5',()=>{
  for(const year of [2026,2027]){
    assert.equal(info(new Date(year-1,11,31)),null);
    for(let day=1;day<=4;day++)assert.ok(info(new Date(year,0,day)),`${year}-01-${day}`);
    assert.equal(info(new Date(year,0,5)),null);
    assert.equal(info(new Date(year,0,7)).name,'Православное Рождество');
  }
});

test('fixed holidays use local calendar fields, including the full Nauryz range',()=>{
  const cases=[[3,8],[3,21],[3,22],[3,23],[5,1],[5,7],[5,9],[7,6],[10,25],[12,16]];
  for(const [month,day] of cases){
    assert.ok(info(new Date(2027,month-1,day,0,1)),`2027-${month}-${day} start`);
    assert.ok(info(new Date(2027,month-1,day,23,59)),`2027-${month}-${day} end`);
  }
  assert.equal(info(new Date(2027,2,20)),null);
  assert.equal(info(new Date(2027,2,24)),null);
});

test('2026 observed days and Kurban Ait never leak into another year',()=>{
  const cases=[[3,9],[3,24],[3,25],[5,11],[5,27],[10,26]];
  for(const [month,day] of cases){
    assert.ok(info(new Date(2026,month-1,day)),`2026-${month}-${day}`);
    assert.equal(info(new Date(2025,month-1,day)),null);
    assert.equal(info(new Date(2027,month-1,day)),null);
  }
  assert.equal(info(new Date(2026,4,27)).name,'Курбан айт');
  assert.equal(info(new Date(2026,4,28)),null);
});

test('holiday lookup leaves dates unchanged and returns independent descriptions',()=>{
  const date=new Date(2026,2,24,10,15),stamp=date.getTime(),first=info(date);
  first.name='Changed';
  assert.equal(date.getTime(),stamp);
  assert.equal(info(date).name,'Наурыз мейрамы, перенесённый выходной');
  for(const value of [new Date(NaN),null,undefined,'2026-01-01',{}])assert.equal(info(value),null);
});
