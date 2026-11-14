const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/PC/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const M=require('./class-hub-model.js'),root=__dirname;
const today=M.day(new Date()),p=M.period('week');
const fixture={students:[{id:'google-HS01',studentCode:'HS01',name:'Học sinh kiểm thử',points:25,stars:20,group:'Tổ 1',history:[{id:'h1',date:p.start,points:10,reason:'Hỗ trợ bạn'},{id:'h2',date:p.priorStart,points:2,reason:'Tiến bộ'}]}],companions:[{id:77,studentId:'google-HS01',startDate:p.start,issue:'Hồ sơ cũ',measures:'Trao đổi'}],rewards:[{id:'r1',name:'Sổ tay',cost:5,bg:'bg-purple-100',color:'text-purple-600',icon:'ph-gift'}]};
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try {
  let parentPrivateReads=0,snapshot=null,revision=0,tx='',failCommit=false,stageCount=0,readCount=0,commitCount=0,slowStage=false,releaseStage,failSources=false;
  let sourceVersion=1,failScores=false,holdScores=false,releaseScores,scoreReads=0;
  const chunks=new Map();const errors=[];
  async function createPage(seed=true,parent=false) {
   const page=await browser.newPage({viewport:{width:1280,height:720}});
   page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
   await page.addInitScript(({fixture,seed})=>{if(seed)localStorage.setItem('chuyen_tau_data',JSON.stringify(fixture));localStorage.setItem('lop12a5_teacher_access_v1',JSON.stringify({key:'test-key',expiresAt:Date.now()+86400000}));}, {fixture,seed});
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.hostname==='test.local'){
     const file=u.pathname.slice(1)||'index.html';
     if(!/^[\w.-]+$/.test(file)||!fs.existsSync(path.join(root,file)))return route.fulfill({status:404,body:''});
     return route.fulfill({contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html',body:fs.readFileSync(path.join(root,file),'utf8')});
    }
    if(u.hostname==='cdn.tailwindcss.com')return route.fulfill({contentType:'application/javascript',body:fs.readFileSync(path.join(root,'../../tmp/tailwind-mobile-check.js'),'utf8')});
    if(u.hostname==='script.google.com') {
     const params=Object.fromEntries(u.searchParams),mode=params.mode;if(parent&&mode.startsWith('hub-'))parentPrivateReads++;let response={ok:true};
     if(mode==='class')response={ok:true,students:fixture.students.map(s=>({studentCode:s.studentCode,name:s.name})),attendance:[],spreadsheetUrl:'https://docs.google.com/spreadsheets/d/test-fixture'};
     if(mode==='hub-read'){readCount++;response={ok:true,revision,tx,snapshot};}
     if(mode==='hub-stage'){stageCount++;chunks.set(params.tx+':'+params.index,params.data);response={ok:true,staged:Number(params.index)};if(slowStage){slowStage=false;await new Promise(resolve=>releaseStage=resolve);}}
     if(mode==='hub-commit'){
      commitCount++;
      if(failCommit)response={ok:false,message:'Lỗi lưu thử nghiệm'};
      else if(Number(params.revision)!==revision)response={ok:false,conflict:true,message:'Dữ liệu đã đổi từ phiên khác'};
      else {snapshot=JSON.parse(Buffer.from(Array.from({length:Number(params.total)},(_,i)=>chunks.get(params.tx+':'+i)).join(''),'base64').toString('utf8'));revision++;tx=params.tx;response={ok:true,revision,tx,updatedAt:new Date().toISOString()};}
     }
     if(mode==='hw-list')response={ok:true,posts:[]};
     if(mode==='score-book'){scoreReads++;if(holdScores){holdScores=false;await new Promise(resolve=>releaseScores=resolve);}response=failScores?{ok:false,message:'Lỗi mạng thử'}:{ok:true,updatedAt:new Date().toISOString(),scoreBook:{tests:[{code:'TOAN_BAI_01',title:'Chương Vecto '+sourceVersion,date:today,subjectCode:'TOAN'}],students:[{studentCode:'HS01',scores:{TOAN_BAI_01:{score:sourceVersion+3}}}],loaded:true}};}
     if(mode==='homework')response={ok:true,records:[],students:[]};
     if(mode==='weekly-comments')response={ok:true,records:[],students:[],weeks:[]};
     return route.fulfill({contentType:'application/javascript',body:params.callback+'('+JSON.stringify(response)+');'});
    }
    return route.fulfill({body:''});
   });
   await page.goto('https://test.local/'+(parent?'?phhs=1':''));return page;
  }
  const first=await createPage();
  await first.waitForFunction(()=>state.scoreBook.tests.some(t=>t.title==='Chương Vecto 1'));
  await first.waitForFunction(()=>window.scoreSyncState?.status==='ready');
  sourceVersion=2;
  const second=await createPage();await second.waitForFunction(()=>state.scoreBook.tests.some(t=>t.title==='Chương Vecto 2'));
  await second.evaluate(()=>{switchTab('diem-hoc-tap');});
  await second.waitForFunction(()=>document.getElementById('score-sync-status'));
  assert.match(await second.locator('#score-sync-status').innerText(),/cập nhật/);
  sourceVersion=3;await second.evaluate(()=>window.dispatchEvent(new Event('online')));
  await second.waitForFunction(()=>state.scoreBook.tests.some(t=>t.title==='Chương Vecto 3'));
  await second.waitForTimeout(5100);const focusReads=scoreReads;await second.evaluate(()=>window.dispatchEvent(new Event('focus')));await second.waitForTimeout(300);await second.waitForFunction(()=>window.scoreSyncState.status==='ready');assert(scoreReads>focusReads,'returning to window reads latest marks');
  await second.evaluate(()=>{state.scoreDrafts={TOAN_BAI_01:{HS01:{score:'9',note:'Đang nhập'}}};});
  sourceVersion=4;await second.evaluate(()=>refreshTeacherSavedScores());
  assert.equal(await second.evaluate(()=>state.scoreDrafts.TOAN_BAI_01.HS01.score),'9');
  assert.equal(await second.evaluate(()=>state.scoreBook.tests[0].title),'Chương Vecto 3');
  assert.equal(await second.evaluate(()=>state.hubScoreSource.scoreBook.tests[0].title),'Chương Vecto 4');
  assert.equal(await second.evaluate(()=>window.scoreSyncState.status),'draft');
  await second.evaluate(()=>{state.scoreDrafts={};});
  holdScores=true;const request=second.evaluate(()=>refreshTeacherSavedScores());
  while(!releaseScores)await new Promise(r=>setTimeout(r,10));
  await second.evaluate(()=>{state.scoreDrafts={TOAN_BAI_01:{HS01:{score:'8'}}};});releaseScores();await request;
  assert.equal(await second.evaluate(()=>state.scoreDrafts.TOAN_BAI_01.HS01.score),'8');
  failScores=true;await second.evaluate(()=>refreshTeacherSavedScores());assert.equal(await second.evaluate(()=>window.scoreSyncState.status),'error');
  assert.equal(await second.evaluate(()=>state.hubScoreSource.scoreBook.tests[0].title),'Chương Vecto 4');
  failScores=false;await second.evaluate(()=>{state.scoreDrafts={};});await second.evaluate(()=>refreshTeacherSavedScores());
  assert.equal(await second.evaluate(()=>state.scoreBook.tests[0].title),'Chương Vecto 4');
  const before=scoreReads;await second.evaluate(()=>{forgetTeacherDevice();});await second.evaluate(()=>refreshTeacherSavedScores());assert.equal(scoreReads,before);
  assert.equal(await second.locator('dialog[open]').count(),0,'automatic reconnect never asks for key');
  assert.deepEqual(errors,[]);console.log('PASS: remembered devices startup, second-device latest test, reconnect, draft preservation before/during fetch, failure/retry, forgotten device no prompts');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
