(function(root){
'use strict';
const blocks={A00:['Toán','Lý','Hoá'],A01:['Toán','Lý','Anh'],B00:['Toán','Hoá','Sinh'],C02:['Toán','Văn','Hoá'],D07:['Toán','Hoá','Anh']};
const titleKey=x=>String(x||'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('vi');
const exams=[
 {id:'hk1',label:'Kiểm tra HK I'},
 {id:'gk1',label:'Kiểm tra GK I'},
 {id:'ksdn',label:'Khảo sát đầu năm'}
];
const plain=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().trim().replace(/\s+/g,' ');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>Number(x.toFixed(3)).toLocaleString('vi-VN',{maximumFractionDigits:3});
function build(student,scores){
 const selected=[...new Set(String(student.khoiThi||'').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean))].filter(x=>x!=='X06');
 const code=String(student.studentCode||student.id||'').trim();
 const own=scores.filter(s=>String(s.studentCode||'').trim()===code);
 // Keep each distinct exam title separate, including qualifiers in parentheses.
 const byTitle=new Map();
 for(const row of own){
  const key=titleKey(row.title);
  if(!byTitle.has(key))byTitle.set(key,[]);
  byTitle.get(key).push(row);
 }
 const periods=exams.map(e=>({...e,key:titleKey(e.label)}));
 for(const [key,rows] of byTitle){
  if(periods.some(e=>e.key===key))continue;
  if(!/^(?:ksđn|khảo sát|thi |kiểm tra (?:hk|gk|học kỳ|giữa kỳ|cuối kỳ))/u.test(key))continue;
  if(new Set(rows.map(r=>plain(r.subject))).size<3)continue;
  periods.unshift({id:key,key,label:String(rows[0].title).trim()});
 }
 return selected.map(block=>({block,subjects:blocks[block]||null,exams:blocks[block]?periods.map(exam=>{
  const marks=blocks[block].map(subject=>{
   const matches=(byTitle.get(exam.key)||[]).filter(s=>plain(s.subject)===plain(subject));
   if(matches.length!==1)return {subject,status:matches.length?'duplicate':'missing'};
   const row=matches[0],raw=String(row.score??'').trim().replace(',','.');
   const scaleMatch=String(row.title||'').match(/thang\s*(?:điểm\s*)?(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)/iu);
   const scale=scaleMatch?Number(scaleMatch[1].replace(',','.')):10,value=Number(raw);
   if(!raw||!Number.isFinite(value)||!Number.isFinite(scale)||scale<=0||value<0||value>scale)return {subject,status:'invalid'};
   return {subject,status:'ok',value:value*10/scale,raw:value,scale,date:String(row.date||'')};
  });
  return {...exam,marks,total:marks.every(m=>m.status==='ok')?marks.reduce((sum,m)=>sum+m.value,0):null};
 }):[]}));
}
function render(student,scores){
 const data=build(student,scores);
 return `<section id="exam-block-totals" class="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 md:p-5 mb-6"><h4 class="font-black text-lg text-slate-800">Tổng điểm theo khối thi</h4><p class="text-sm text-slate-500 mt-1 mb-4">Chỉ cộng 3 môn có cùng tên kỳ thi. Tổng điểm tính theo thang 30, chưa cộng điểm ưu tiên. Thiếu điểm một môn sẽ chưa tính tổng.</p>${data.length?data.map(b=>`<div class="mb-4 last:mb-0"><h5 class="font-bold text-indigo-800 mb-3">${esc(b.block)}${b.subjects?' · '+b.subjects.map(esc).join(' + '):''}</h5>${b.subjects?`<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">${b.exams.map(e=>`<article class="rounded-2xl bg-white border border-slate-200 p-4"><div class="font-bold text-slate-700">${esc(e.label)}</div><div class="text-2xl font-black ${e.total===null?'text-slate-500':'text-indigo-700'} mt-2">${e.total===null?'Chưa đủ điểm':fmt(e.total)+' <span class="text-sm font-bold text-slate-400">/ 30</span>'}</div><ul class="mt-3 space-y-2 text-sm text-slate-600">${e.marks.map(m=>`<li><b>${esc(m.subject)}:</b> ${m.status==='ok'?fmt(m.value)+(m.scale!==10?' (quy đổi từ '+fmt(m.raw)+'/'+fmt(m.scale)+')':'')+(m.date?' <span class="text-slate-400">· '+esc(m.date)+'</span>':''):m.status==='duplicate'?'Cần xác nhận bài thi (có nhiều bài trùng tên)':m.status==='invalid'?'Điểm chưa hợp lệ':'Chưa có điểm'}</li>`).join('')}</ul></article>`).join('')}</div>`:'<p class="text-sm text-slate-500">Chưa cấu hình môn cho khối này.</p>'}</div>`).join(''):'<p class="text-sm text-slate-500">Chưa có khối thi được hỗ trợ để tính tổng.</p>'}</section>`;
}
root.ExamBlockTotals={build,render};
if(typeof module!=='undefined')module.exports=root.ExamBlockTotals;
})(typeof window!=='undefined'?window:globalThis);

