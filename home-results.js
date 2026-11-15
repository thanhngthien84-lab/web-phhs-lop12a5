/* Weekly results for the teacher dashboard. Uses saved records, never score drafts. */
(function () {
    const subjects = { TOAN: 'Toán', VAN: 'Văn', ANH: 'Anh', LY: 'Lý', HOA: 'Hoá', SINH: 'Sinh' };
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const levelNames = ['', 'Nhắc nhở', 'Cảnh báo', 'Báo động'];
    const colors = ['bg-emerald-50 text-emerald-700 border-emerald-200', 'bg-yellow-50 text-yellow-800 border-yellow-200', 'bg-orange-50 text-orange-800 border-orange-200', 'bg-red-50 text-red-700 border-red-200'];
    function date(value) {
        let text = String(value || '').trim();
        if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(text)) {
            const stamp = new Date(text);
            if (Number.isNaN(stamp.getTime())) return null;
            const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(stamp);
            const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
            text = `${p.year}-${p.month}-${p.day}`;
        }
        const match = text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/) || text.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
        if (!match) return null;
        const iso = match[1].length === 4;
        const y = Number(iso ? match[1] : match[3]), m = Number(match[2]), d = Number(iso ? match[3] : match[1]);
        const result = new Date(y, m - 1, d);
        return result.getFullYear() === y && result.getMonth() === m - 1 && result.getDate() === d ? result : null;
    }
    const shift = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
    const within = (d, start, end) => d && d >= start && d < end;
    function periods(now) {
        // Completed calendar week, Monday through Sunday, in Vietnam.
        const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
        const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
        const today = new Date(Number(p.year), Number(p.month) - 1, Number(p.day));
        const end = shift(today, -((today.getDay() + 6) % 7));
        return {today, end, start:shift(end,-7), prior:shift(end,-14), four:shift(end,-28), oldFour:shift(end,-35)};
    }
    function conductPeriod(data, p) {
        const mode = ['current','previous','all'].includes(data.homeConductPeriod) ? data.homeConductPeriod : 'current';
        if (mode === 'previous') return {mode,start:p.start,end:p.end,prior:p.prior,priorEnd:p.start,label:'Tuần trước'};
        if (mode === 'all') return {mode,start:new Date(0),end:shift(p.today,1),label:'Toàn bộ lịch sử đến hôm nay'};
        // Compare the same elapsed weekdays, not a partial week with a full week.
        return {mode,start:p.end,end:shift(p.today,1),prior:p.start,priorEnd:shift(p.today,-6),label:'Tuần này đến hôm nay'};
    }
    window.changeHomeConductPeriod = function (value) {
        if (!['current','previous','all'].includes(value)) return;
        state.homeConductPeriod = value; saveData(); renderLayout();
    };
    function conductPeriodSelect() {
        const selected = conductPeriod(state,periods(new Date())).mode;
        return `<label class="text-sm font-bold text-slate-700">Thời gian rèn luyện <select aria-label="Thời gian rèn luyện" onchange="changeHomeConductPeriod(this.value)" class="ml-2 px-3 py-2 rounded-xl border bg-white">${[['current','Tuần này'],['previous','Tuần trước'],['all','Toàn bộ lịch sử']].map(([value,label])=>`<option value="${value}" ${value===selected?'selected':''}>${label}</option>`).join('')}</select></label>`;
    }
    const combinations = { A00:['TOAN','LY','HOA'], A01:['TOAN','LY','ANH'], B00:['TOAN','HOA','SINH'], D01:['TOAN','VAN','ANH'], D07:['TOAN','HOA','ANH'], D08:['TOAN','SINH','ANH'] };
    function priorityKey(data = state) { return (data.academicYear || '2026 - 2027') + ':' + (data.homeSemester || 'HK1'); }
    function studentKey(student) { return String(student.studentCode || student.id).trim(); }
    function prioritySelection(student, data = state) {
        const personal = (((data.settings || {}).studentPrioritySubjects || {})[priorityKey(data)] || {});
        const key = studentKey(student);
        const selected = Object.prototype.hasOwnProperty.call(personal,key)
            ? personal[key] : combinations[String(student.khoiThi || '').trim().toUpperCase()] || [];
        const valid = Array.isArray(selected) ? [...new Set(selected)].filter(code=>subjects[code]) : [];
        return ['TOAN','VAN',...valid.filter(code=>code!=='TOAN' && code!=='VAN')];
    }
    function priorities(student, data = state) {
        const selected = prioritySelection(student,data);
        // Never guess which optional subjects to discard from an old oversized selection.
        return selected.length <= 4 ? selected : ['TOAN','VAN'];
    }
    function savedScores(student, data = state) {
        return window.ClassHubModel.savedScoreRows(data,student)
            .map(s=>({...s,subject:subjects[s.subjectCode]||s.subject||s.subjectCode,value:s.score,day:date(s.date)}));
    }
    const homeworkLabels = {done:'Hoàn thành',missing:'Chưa làm',partial:'Làm chưa đủ',supplemented:'Đã bổ sung'};
    const homeworkFault = status => status === 'missing' || status === 'partial';
    const dayKey = d => d ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` : '';
    function homeworkRecords(student, data = state) {
        const latest = new Map();
        for (const record of (data.homeHomework || {}).records || []) {
            if (String(record.studentCode || '').trim() !== studentKey(student) || !homeworkLabels[record.status] || !subjects[record.subjectCode]) continue;
            const day = date(record.date), key = `${dayKey(day) || record.date}|${record.subjectCode}|${studentKey(student)}`;
            const item = {...record, day, key, fault:homeworkFault(record.status) || homeworkFault(record.initialStatus) || record.status === 'supplemented'};
            const previous = latest.get(key);
            const stamp = Date.parse(record.updatedAt || '') || 0;
            if (!previous || stamp >= (Date.parse(previous.updatedAt || '') || 0)) latest.set(key,item);
        }
        return [...latest.values()];
    }
    function homeworkDescription(record) {
        const initial = homeworkFault(record.initialStatus) ? homeworkLabels[record.initialStatus] : '';
        return `BTVN ${subjects[record.subjectCode]} · ${record.date} · ${record.title || 'Bài tập'}: ${homeworkLabels[record.status]}${initial && record.status !== record.initialStatus ? ` (ban đầu: ${initial})` : ''}${record.note ? ` · ${record.note}` : ''}`;
    }
    window.rememberHomeHomework = function (records) {
        state.homeHomework = {records:JSON.parse(JSON.stringify(records || [])),updatedAt:new Date().toISOString()};
        saveData();
    };
    let homeworkLoading = false, openProfileId;
    window.refreshHomeHomework = async function () {
        if (homeworkLoading) return;
        homeworkLoading = true;
        try {
            const key = await getGoogleAdminKey(); if (!key) return;
            const response = await homeworkRequest('homework',{adminKey:key});
            rememberHomeHomework(response.records || []); rememberGoogleAdminKey(key);
            showToast('Đã tải BTVN để đánh giá rèn luyện.','success');
        } catch(error) { showToast(error.message,'error'); }
        finally {
            homeworkLoading = false; renderLayout();
            if (openProfileId !== undefined && document.getElementById('parent-view-modal')) showParentView(openProfileId);
        }
    };
    function homeworkStatusNotice(data = state) {
        const saved = data.homeHomework;
        return `<div class="rounded-xl border border-indigo-100 bg-indigo-50 p-4 text-sm text-indigo-900"><div class="flex flex-wrap justify-between gap-3 items-center"><span>${saved ? `BTVN đã tải lúc ${esc(new Date(saved.updatedAt).toLocaleString('vi-VN'))}. Dùng bản đã lưu, cần tải lại để nhận thay đổi từ Sheet.` : 'Chưa tải BTVN: kết quả rèn luyện hiện chưa bao gồm dữ liệu bài tập.'}</span><button type="button" onclick="refreshHomeHomework()" ${homeworkLoading?'disabled':''} class="px-3 py-2 rounded-lg bg-white font-bold">${homeworkLoading?'Đang tải…':'Tải BTVN mới nhất'}</button></div></div>`;
    }
    function homeworkProfile(student) {
        const rows = homeworkRecords(student).sort((a,b)=>(b.day?.getTime()||0)-(a.day?.getTime()||0));
        const summary = Object.entries(homeworkLabels).map(([status,label])=>`${label}: ${rows.filter(r=>r.status===status).length}`).join(' · ');
        return `<div class="mt-5 border-t pt-5"><h4 class="font-bold mb-3">Lịch sử BTVN — tất cả các môn</h4>${homeworkStatusNotice()}<p class="text-sm font-bold my-3">${esc(summary)}</p>${rows.length ? rows.map(r=>`<div class="py-3 border-b"><strong class="${homeworkFault(r.status)?'text-orange-700':'text-emerald-700'}">${esc(homeworkDescription(r))}</strong>${r.supplementedAt?`<p class="text-sm text-slate-500">Bổ sung lúc: ${esc(r.supplementedAt)}</p>`:''}</div>`).join('') : '<p class="text-sm text-slate-500 mt-3">Chưa có bản ghi BTVN đã tải cho học sinh này.</p>'}</div>`;
    }
    function academicInsights(all, selected, today) {
        const anchor = new Date(2026,9,5), dayNumber = d => Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()) / 86400000;
        const batch = d => Math.floor((dayNumber(d)-dayNumber(anchor))/14);
        const currentBatch = batch(today), start = shift(anchor,currentBatch*14), end = shift(start,14);
        const fmt = d => `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
        const normalized = all.map(s=>{
            // Only an explicitly labelled scale is converted; never infer from the mark.
            const match=String(s.title||'').match(/thang\s*(?:điểm\s*)?(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)/iu);
            const scale=match?Number(match[1].replace(',','.')):10;
            if(!Number.isFinite(scale)||scale<=0||!Number.isFinite(s.value)||s.value<0||s.value>scale)return null;
            return {...s,rawValue:s.value,scale,value:s.value*10/scale};
        }).filter(Boolean);
        const mark=s=>s.scale!==10?`${s.rawValue}/${s.scale} (quy đổi ${Number(s.value.toFixed(3))}/10)`:String(s.value);
        const rows = normalized.filter(s=>s.day && s.day<=today && Number.isFinite(s.value)).sort((a,b)=>a.day-b.day);
        const priorityNames = selected.map(c=>subjects[c]);
        const monitored = rows.filter(s=>priorityNames.includes(s.subject));
        const current = monitored.filter(s=>s.day>=start && s.day<end);
        const low = current.filter(s=>s.value<5);
        const history = new Map();
        monitored.filter(s=>s.day>=anchor && s.day<start && s.value<5).forEach(s=>{
            const id=batch(s.day); if(!history.has(id))history.set(id,[]); history.get(id).push(s);
        });
        const carry=[];
        for(const [id, faults] of history) {
            const pending=[...new Set(faults.map(s=>s.subject))].filter(name=>{
                const lastLow=faults.filter(s=>s.subject===name).at(-1);
                const later=rows.filter(s=>s.subject===name && s.day>lastLow.day);
                return !later.length || later.filter(s=>+s.day===+later.at(-1).day).some(s=>s.value<5);
            });
            if(pending.length)carry.push({level:faults.length>=2?3:1,period:`${fmt(shift(anchor,id*14))} – ${fmt(shift(anchor,id*14+13))}`,details:pending.map(name=>{
                const last=rows.filter(s=>s.subject===name).at(-1);
                return `${name}: điểm gần nhất ${mark(last)} (${fmt(last.day)}); tiếp tục theo dõi, chưa có kết quả đạt từ 5 sau bài thấp gần nhất`;
            })});
        }
        const trends=Object.values(subjects).map(name=>{
            const items=rows.filter(s=>s.subject===name), days=new Map();
            items.forEach(s=>{const key=+s.day;days.set(key,Math.min(days.has(key)?days.get(key):10,s.value));});
            const distinct=[...days].map(([day,value])=>({day:new Date(day),value}));
            const recent=distinct.slice(-4), last=recent.at(-1), three=recent.slice(-3);
            const strong=three.length===3 && three.every(s=>s.value>=8);
            const mean=recent.length===4?recent.slice(0,3).reduce((sum,s)=>sum+s.value,0)/3:null;
            const sharp=mean!==null && mean-last.value>=1.5-1e-9;
            const declining=three.length===3 && three[0].value>three[1].value && three[1].value>three[2].value && three[0].value-three[2].value>=1;
            const increasing=three.length===3 && three[0].value<three[1].value && three[1].value<three[2].value;
            const recovery=recent.length>=2 && recent.at(-2).value<5 && last.value>=5;
            const concern=sharp||declining, improving=increasing||recovery;
            const status=concern?'Cần quan tâm':strong?'Duy trì tốt':improving?'Có tín hiệu cải thiện':recent.length<3?'Chưa đủ dữ liệu':'Chưa có xu hướng rõ rệt';
            const reasons=[];
            if(sharp)reasons.push(`Bài mới giảm ${(mean-last.value).toFixed(1)} điểm so với trung bình 3 lần kiểm tra trước`);
            if(declining)reasons.push(`Giảm liên tiếp ${(three[0].value-three[2].value).toFixed(1)} điểm qua 3 lần kiểm tra`);
            if(strong)reasons.push('3 lần kiểm tra gần nhất đều đạt từ 8 điểm');
            if(improving)reasons.push(recovery?'Đã có kết quả từ 5 sau bài dưới 5':'Điểm tăng qua 3 lần kiểm tra gần nhất');
            if(!items.length)reasons.push('Đang chờ kết quả');
            return {subject:name,status,concern,strong,improving,points:items.slice(-4).map(s=>({value:s.value,rawValue:s.rawValue,scale:s.scale,date:fmt(s.day),title:s.title||'Bài kiểm tra'})),latestDate:last?fmt(last.day):'',stale:Boolean(last&&last.day<start),details:reasons};
        });
        return {period:`${fmt(start)} – ${fmt(shift(end,-1))}`,level:low.length>=2?3:low.length?1:0,count:current.length,subjectCount:new Set(current.map(s=>s.subject)).size,lowCount:low.length,
            details:low.map(s=>`${s.subject}: ${mark(s)} điểm · ${fmt(s.day)} · ${s.title||'Bài kiểm tra'}`),carry,trends};
    }

    function model(data, now = new Date()) {
        const p = periods(now), cp = conductPeriod(data,p), result = {p, conductPeriod:cp, conduct:[], conductProgress:[], academic:[], academicProgress:[], insights:[], undated:0, unconfigured:[]};
        (data.students || []).forEach(student => {
            const selected = priorities(student,data);
            if (prioritySelection(student,data).length !== 4) result.unconfigured.push(student);
            const homework = homeworkRecords(student,data);
            const homeworkKeys = new Set(homework.map(r=>r.key));
            const history = (student.history || []).filter(h => !h.reversedAt && !h.reverses && !/\[Học tập\]|đổi quà/i.test(h.reason || '') && !(h.homeworkKey && homeworkKeys.has(h.homeworkKey)));
            const dated = history.map(h => ({...h, day:date(h.date)}));
            result.undated += dated.filter(h => !h.day).length + homework.filter(h=>!h.day).length;
            const recent = dated.filter(h => within(h.day,cp.start,cp.end));
            const old = cp.mode === 'all' ? [] : dated.filter(h => within(h.day,cp.prior,cp.priorEnd));
            const faults = recent.filter(h => Number(h.points) < 0), oldFaults = old.filter(h => Number(h.points) < 0);
            const homeworkRecent = homework.filter(h=>within(h.day,cp.start,cp.end));
            const homeworkFaults = homeworkRecent.filter(h=>h.fault);
            const oldHomeworkFaults = cp.mode === 'all' ? [] : homework.filter(h=>within(h.day,cp.prior,cp.priorEnd) && h.fault);
            const count = faults.length + homeworkFaults.length, oldCount = oldFaults.length + oldHomeworkFaults.length;
            if (count) result.conduct.push({student, level:Math.min(3,count), details:[...faults.map(h=>h.reason || 'Lỗi rèn luyện'),...homeworkFaults.map(homeworkDescription)]});
            const improvements = recent.filter(h => Number(h.points) > 0).map(h => h.reason || 'Được giáo viên ghi nhận tiến bộ');
            homework.filter(h=>h.status==='supplemented' && within(date(h.supplementedAt),cp.start,cp.end)).forEach(h=>improvements.push(`Đã khắc phục — ${homeworkDescription(h)}`));
            homework.filter(h=>h.status==='done' && homeworkFault(h.initialStatus) && within(date(h.updatedAt),cp.start,cp.end)).forEach(h=>improvements.push(`Đã hoàn thành sau ghi nhận thiếu bài — ${homeworkDescription(h)}`));
            if (oldCount > count) improvements.push(`Giảm số lần ghi nhận lỗi: ${oldCount} → ${count}`);
            if (improvements.length) result.conductProgress.push({student,level:0,details:improvements});
            const all = savedScores(student, data);
            result.undated += all.filter(s => !s.day).length;
            const info=academicInsights(all,selected,p.today);
            result.insights.push({student,info});
            const level=Math.max(info.level,...info.carry.map(c=>c.level));
            if(level)result.academic.push({student,level,details:[...info.details,...info.carry.flatMap(c=>['Đợt '+c.period,...c.details])]});
            const gains=info.trends.filter(t=>t.improving).map(t=>t.subject+': '+t.details.join(' · '));
            if(gains.length)result.academicProgress.push({student,level:0,details:gains});
        });
        result.conduct.sort((a,b)=>b.level-a.level);
        result.academic.sort((a,b)=>b.level-a.level);
        return result;
    }
function renderAcademicInsights(info) {
    const esc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    if(!info)return '<p>Chưa tải được đánh giá học tập.</p>';
    const box=(level,title,details)=>`<article class="rounded-2xl border p-4 ${level===-1?'bg-emerald-50 border-emerald-200 text-emerald-800':level===3?'bg-red-50 border-red-200 text-red-800':level?'bg-yellow-50 border-yellow-200 text-yellow-900':'bg-slate-50 border-slate-200 text-slate-700'}"><strong>${esc(title)}</strong><ul class="mt-2 space-y-1 text-sm">${details.map(s=>`<li>${esc(s)}</li>`).join('')}</ul></article>`;
    const status=info.level===3?'🔴 Cảnh báo đỏ':info.level?'🟡 Nhắc nhở':info.count?'Chưa ghi nhận bài dưới 5 trong đợt':'Đang chờ kết quả mới';
    return `<div class="grid lg:grid-cols-2 gap-5"><section class="space-y-3"><h3 class="font-black text-xl">Cảnh báo cần quan tâm</h3><p class="text-sm text-slate-500">Đợt ${esc(info.period)} · 4 môn ưu tiên</p>${box(info.level,status,[`Đã có ${info.count} bài ở ${info.subjectCount} môn ưu tiên; ${info.lowCount} bài dưới 5.`,...info.details])}<p class="text-xs text-slate-500">1 bài dưới 5: vàng; từ 2 bài: đỏ. Cập nhật ngay theo ngày kiểm tra trong đợt.</p>${info.carry.map(c=>box(c.level,'Cảnh báo từ đợt '+c.period,c.details)).join('')}</section><section class="space-y-3"><h3 class="font-black text-xl">Xu hướng học tập — tất cả các môn</h3>${info.trends.map(t=>box(t.concern?1:t.strong||t.improving?-1:0,(t.concern?'🟡 ':t.strong?'🌟 ':t.improving?'🌱 ':'')+t.subject+' — '+t.status,[...t.details,t.points.length?t.points.map(p=>`${p.scale && p.scale!==10 ? p.rawValue+'/'+p.scale+' → '+Number(p.value.toFixed(3))+'/10' : p.value} (${p.date})`).join(' → '):'Chưa có điểm',t.stale?'Chưa có kết quả mới trong đợt hiện tại':''].filter(Boolean))).join('')}<p class="text-xs text-slate-500">Xu hướng so với chính học sinh, qua các lần kiểm tra gần nhất. Nếu nhiều bài cùng ngày, dùng điểm thấp nhất của ngày để tránh suy đoán thứ tự. Bài ghi rõ thang điểm riêng được quy về thang 10 để đánh giá; điểm gốc vẫn giữ nguyên. Độ khó các bài có thể khác nhau.</p></section></div>`;
}

    let trendGroup='concern',trendSubject='',trendQuery='';
    window.setTrendFilter=function(kind,value){if(kind==='group')trendGroup=value;if(kind==='subject')trendSubject=value;if(kind==='query')trendQuery=value;const host=document.getElementById('teacher-insights');if(host)host.outerHTML=renderTeacherInsights(model(state));};
    function renderTeacherInsights(r){
        const groups=[['concern','🟡 Cần quan tâm'],['improving','🌱 Cải thiện'],['strong','🌟 Duy trì tốt'],['all','Tất cả']];
        const matches=(row,g)=>row.info.trends.filter(t=>(!trendSubject||t.subject===trendSubject)&&(g==='all'||t[g]));
        const filtered=r.insights.filter(row=>row.student.name.toLocaleLowerCase('vi').includes(trendQuery.toLocaleLowerCase('vi'))&&matches(row,trendGroup).length);
        return '<section id="teacher-insights" class="bg-white border rounded-3xl p-5 space-y-4"><h2 class="text-xl font-black">Kết quả học tập của lớp</h2><h3 class="font-bold">Cảnh báo 4 môn ưu tiên</h3><div class="grid md:grid-cols-2 gap-3">'+cards(r.academic,'Chưa có cảnh báo từ dữ liệu đã lưu.')+'</div><h3 class="font-bold pt-4">Xu hướng tất cả các môn</h3><div class="flex flex-wrap gap-3">'+groups.map(([g,label])=>'<button class="rounded-xl border p-3 '+(g===trendGroup?'bg-indigo-100':'')+'" onclick="setTrendFilter(\'group\',\''+g+'\')">'+label+' · '+r.insights.filter(row=>matches(row,g).length).length+' HS</button>').join('')+'</div><div class="flex flex-wrap gap-3"><select aria-label="Lọc môn xu hướng" class="border rounded-xl p-3" onchange="setTrendFilter(\'subject\',this.value)"><option value="">Tất cả các môn</option>'+Object.values(subjects).map(n=>'<option '+(n===trendSubject?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select><input aria-label="Tìm học sinh theo xu hướng" placeholder="Tìm học sinh" class="border rounded-xl p-3" value="'+esc(trendQuery)+'" onchange="setTrendFilter(\'query\',this.value)"></div><p class="text-sm text-slate-500">'+filtered.length+' học sinh · '+filtered.reduce((n,row)=>n+matches(row,trendGroup).length,0)+' môn phù hợp. Một em có thể thuộc nhiều nhóm.</p>'+filtered.map(row=>'<details class="border rounded-2xl p-4"><summary class="cursor-pointer"><strong>'+esc(row.student.name)+'</strong><span class="block text-sm mt-2">'+matches(row,trendGroup).map(t=>esc(t.subject+': '+t.status+' · '+t.points.map(p=>p.value).join(' → ')+' · '+(t.latestDate||'Chưa có điểm')+(t.stale?' · Chưa có kết quả mới trong đợt':''))).join('<br>')+'</span></summary><div class="mt-4">'+renderAcademicInsights(row.info)+'</div><button class="mt-3 text-indigo-700 font-bold" onclick="openHomeStudent('+toInlineJsValue(row.student.id)+')">Xem chi tiết điểm</button></details>').join('')+(filtered.length?'':'<p>Chưa có học sinh phù hợp với bộ lọc.</p>')+'</section>';
    }

    function cards(rows, empty) {
        if (!rows.length) return `<p class="p-6 text-sm text-slate-500 text-center border border-dashed border-slate-200 rounded-2xl">${esc(empty)}</p>`;
        return rows.map(row => `<button type="button" onclick="openHomeStudent(${toInlineJsValue(row.student.id)})" class="w-full text-left p-4 rounded-2xl border ${colors[row.level]} hover:shadow-md focus:ring-2 focus:ring-indigo-400 transition-all"><span class="flex items-center justify-between gap-3"><strong>${esc(row.student.name)}</strong><span class="text-xs font-bold">${row.level ? levelNames[row.level] : 'Tiến bộ'} ↗</span></span><span class="block text-xs opacity-70 mt-1">${esc(row.student.group || 'Chưa phân tổ')}</span><span class="block mt-3 text-sm leading-6">${[...new Set(row.details)].map(esc).join('<br>')}</span></button>`).join('');
    }
    function section(title, icon, current, progress, note, empty, progressEmpty='Chưa có ghi nhận tiến bộ trong tuần vừa qua.') {
        const action = title === 'Kết quả rèn luyện'
            ? `<button onclick="switchTab('tich-diem')" class="text-sm font-bold text-indigo-700 px-3 py-2 bg-indigo-50 rounded-xl">Nhập ghi nhận rèn luyện</button>`
            : `<button onclick="switchTab('diem-hoc-tap')" class="text-sm font-bold text-indigo-700 px-3 py-2 bg-indigo-50 rounded-xl">Nhập / tải điểm</button>`;
        return `<section class="bg-white rounded-3xl border border-slate-200 p-5 md:p-7 shadow-sm"><div class="flex flex-wrap items-center justify-between gap-3"><h2 class="text-xl font-black text-slate-800">${icon} ${title}</h2><div class="flex flex-wrap items-center gap-3">${title === 'Kết quả rèn luyện' ? conductPeriodSelect() : ''}${action}</div></div><p class="text-sm text-slate-500 mt-2 mb-6">${note}</p><div class="grid md:grid-cols-2 gap-6"><div><h3 class="font-bold text-slate-700 mb-4">Hiện trạng <span class="text-xs bg-slate-100 rounded-full px-2 py-1">${current.length} học sinh</span></h3><div class="space-y-3">${cards(current,empty)}</div></div><div><h3 class="font-bold text-emerald-700 mb-4">🌱 Tiến bộ <span class="text-xs bg-emerald-50 rounded-full px-2 py-1">${progress.length} học sinh</span></h3><div class="space-y-3">${cards(progress,progressEmpty)}</div></div></div></section>`;
    }
    window.renderViewTongQuan = function () {
        const r = model(state), configured = (state.students || []).length - r.unconfigured.length, fmt = d => d.toLocaleDateString('vi-VN');
        return `<div class="max-w-7xl mx-auto space-y-6 pb-12 animate-fade-in"><header class="rounded-3xl bg-white border border-slate-200 p-5 md:p-7"><div class="flex flex-wrap justify-between items-center gap-4"><div><h1 class="text-2xl font-black text-slate-800">Tổng quan kết quả của lớp</h1><p class="text-sm text-slate-500 mt-2">Đợt học tập 14 ngày: ${esc(r.insights[0]?.info.period || academicInsights([],[],r.p.today).period)}</p></div><div class="flex gap-2 flex-wrap"><select aria-label="Năm học" onchange="state.academicYear=this.value;saveData();renderLayout()" class="p-3 rounded-xl border font-bold">${['2025 - 2026','2026 - 2027','2027 - 2028'].map(y=>`<option ${y===(state.academicYear||'2026 - 2027')?'selected':''}>${y}</option>`).join('')}</select><select aria-label="Học kỳ thiết lập môn ưu tiên" onchange="state.homeSemester=this.value;saveData();renderLayout()" class="p-3 rounded-xl border font-bold"><option value="HK1" ${state.homeSemester!=='HK2'?'selected':''}>Học kỳ I</option><option value="HK2" ${state.homeSemester==='HK2'?'selected':''}>Học kỳ II</option></select></div></div></header>
        ${homeworkStatusNotice()}${section('Kết quả rèn luyện','🧭',r.conduct,r.conductProgress,`${r.conductPeriod.label}${r.conductPeriod.mode==='all' ? '' : ': '+fmt(r.conductPeriod.start)+' – '+fmt(shift(r.conductPeriod.end,-1))}. Ghi nhận giáo viên và BTVN tất cả các môn. Mỗi bài chưa làm/làm chưa đủ tính 1 lần; đã bổ sung vẫn giữ lỗi ban đầu và ghi nhận khắc phục theo ngày bổ sung. 1 lần nhắc nhở, 2 lần cảnh báo, từ 3 lần báo động.`, 'Chưa ghi nhận lỗi rèn luyện trong khoảng thời gian đã chọn.', 'Chưa có ghi nhận tiến bộ trong khoảng thời gian đã chọn.')}
        <div class="bg-indigo-50 border border-indigo-100 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"><div><strong class="text-indigo-900">4 môn theo dõi của từng học sinh · ${esc(state.homeSemester||'HK1')}</strong><p class="text-sm text-indigo-700 mt-1">Toán, Văn bắt buộc + 2 môn chọn riêng. ${configured}/${(state.students||[]).length} học sinh đã đủ 4 môn.</p></div><button onclick="openHomePriorities()" class="px-4 py-3 rounded-xl bg-indigo-600 text-white font-bold">Chọn môn theo học sinh</button></div>
        ${r.unconfigured.length?`<div class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><strong>${r.unconfigured.length} học sinh cần bổ sung lựa chọn để đủ 4 môn:</strong> ${r.unconfigured.map(s=>esc(s.name)).join(', ')}. Toán và Văn vẫn luôn được theo dõi.</div>`:''}
        ${renderTeacherInsights(r)}
        ${r.undated?`<p class="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-4">Có ${r.undated} bản ghi thiếu ngày hợp lệ, chưa được tính vào báo cáo tuần. Hãy bổ sung ngày trong dữ liệu nguồn.</p>`:''}<p class="text-xs text-slate-500">Bấm vào học sinh để xem hồ sơ tra cứu PHHS. Báo cáo dùng dữ liệu đã lưu trên máy; có thể tải điểm mới nhất trong Kết quả học tập.</p></div>`;
    };
    window.openHomePriorities = function () {
        const rows = (state.students || []).map(student => {
            const selected = prioritySelection(student);
            return `<fieldset data-priority-student="${esc(studentKey(student))}" class="border rounded-2xl p-4 min-w-0"><legend class="font-bold px-2">${esc(student.name)} · ${esc(student.studentCode || '')}</legend><p class="text-xs text-slate-500 mb-3">Khối thi: ${esc(student.khoiThi || 'Chưa có')} · <span data-priority-count>${selected.length}/4 môn${selected.length===3?' — cần chọn thêm 1 môn':''}</span></p><div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${Object.entries(subjects).map(([code,name])=>`<label class="p-2 rounded-lg border flex gap-2 items-center text-sm ${code==='TOAN'||code==='VAN'?'bg-indigo-50':'cursor-pointer'}"><input type="checkbox" value="${code}" onchange="updateHomePriorityCount(this)" ${selected.includes(code)?'checked':''} ${code==='TOAN'||code==='VAN'?'disabled':''}>${name}${code==='TOAN'||code==='VAN'?'<span class="text-[10px] text-indigo-700">Bắt buộc</span>':''}</label>`).join('')}</div></fieldset>`;
        }).join('');
        document.getElementById('modal-container').innerHTML = `<div id="home-priorities-modal" class="fixed inset-0 z-[100] bg-slate-900/60 flex items-center justify-center p-3 sm:p-4"><div role="dialog" aria-modal="true" aria-labelledby="home-priorities-title" class="bg-white rounded-3xl p-5 sm:p-6 w-full max-w-3xl max-h-[90dvh] flex flex-col"><h2 id="home-priorities-title" class="text-xl font-black">4 môn theo dõi của từng học sinh</h2><p class="text-sm text-slate-500 mt-2 mb-4">${esc(state.academicYear||'2026 - 2027')} · ${esc(state.homeSemester||'HK1')}. Toán và Văn bắt buộc. Chọn thêm đúng 2 môn cho từng em. Tự lấy các môn từ khối thi đã nhập; D01 có sẵn Anh, cần chọn thêm 1 môn. Lựa chọn được lưu trên thiết bị này.</p><div class="space-y-4 overflow-y-auto min-h-0 pr-1">${rows || '<p class="text-slate-500 py-5">Chưa có học sinh. Hãy tải danh sách lớp trước.</p>'}</div><p id="home-priority-error" role="status" class="text-sm text-red-700 mt-3"></p><div class="flex justify-end gap-3 pt-4"><button onclick="closeModal('home-priorities-modal')" class="px-4 py-3 rounded-xl border">Hủy</button><button onclick="saveHomePriorities()" class="px-5 py-3 rounded-xl bg-indigo-600 text-white font-bold">Lưu lựa chọn</button></div></div></div>`;
    };
    window.updateHomePriorityCount = function (input) {
        const row = input.closest('[data-priority-student]');
        row.dataset.changed = 'true';
        const count = row.querySelectorAll('input:checked').length;
        row.querySelector('[data-priority-count]').textContent = `${count}/4 môn${count !== 4 ? ' — cần chọn đúng 2 môn ngoài Toán và Văn' : ''}`;
    };
    window.saveHomePriorities = function () {
        const changes = {};
        const rows = Array.from(document.querySelectorAll('[data-priority-student]'));
        for (const row of rows) {
            if (row.dataset.changed !== 'true') continue;
            const selected = Array.from(row.querySelectorAll('input:checked'),x=>x.value);
            if (selected.length !== 4 || !selected.includes('TOAN') || !selected.includes('VAN')) {
                document.getElementById('home-priority-error').textContent = `${row.querySelector('legend').textContent}: cần Toán, Văn và đúng 2 môn tự chọn (đang chọn ${selected.length}/4 môn).`;
                row.scrollIntoView({block:'nearest'});
                return;
            }
            if (row.dataset.changed === 'true') changes[row.dataset.priorityStudent] = selected;
        }
        state.settings = state.settings || {};
        state.settings.studentPrioritySubjects = state.settings.studentPrioritySubjects || {};
        state.settings.studentPrioritySubjects[priorityKey()] = {...(state.settings.studentPrioritySubjects[priorityKey()] || {}), ...changes};
        saveData(); closeModal('home-priorities-modal'); renderLayout();
    };
    const parentRenderer = showParentView;
    window.showParentView = function (id) {
        if (isParentPortalMode()) return parentRenderer(id);
        const student = state.students.find(s=>s.id===id); if (!student) return;
        openProfileId = id;
        const code = String(student.studentCode || student.id).trim();
        // Reuse the PHHS renderer with current saved scores, without a parent lookup request.
        const scores = savedScores(student).map(({day,value,...s})=>({...s,score:value,studentCode:code}));
        const original = state.scores;
        try { state.scores = [...(original||[]).filter(s=>String(s.studentCode).trim()!==code),...scores]; parentRenderer(id); }
        finally { state.scores = original; }
        const main = document.querySelector('#parent-view-modal main');
        if(main) main.insertAdjacentHTML('afterbegin',`<div class="rounded-2xl border border-indigo-100 bg-indigo-50 p-4 text-sm text-indigo-900"><strong>Môn theo dõi:</strong> ${priorities(student).map(code=>esc(subjects[code])).join(' · ')}${prioritySelection(student).length!==4?' · Cần bổ sung để đủ 4 môn':''}</div>`);
        if(main) main.insertAdjacentHTML('beforeend',`<section class="bg-white rounded-3xl border p-5"><h3 class="font-black text-xl mb-4">Kết quả rèn luyện</h3>${(student.history||[]).length?(student.history||[]).slice().reverse().map(h=>`<div class="py-3 border-b"><strong>${esc(h.reason)}</strong><p class="text-sm text-slate-500">${esc(h.date)} · ${esc(h.points)} điểm</p></div>`).join(''):'Chưa có ghi nhận.'}${homeworkProfile(student)}</section>`);
    };
    window.openHomeStudent = function (id) { showParentView(id); };
    window.getAcademicSubjectTrend = function(id, subject) { const student=state.students.find(s=>s.id===id); return student ? academicInsights(savedScores(student),priorities(student),periods(new Date()).today).trends.find(t=>t.subject===subject) : null; };
    window.homeResultsModel = model;
}());
