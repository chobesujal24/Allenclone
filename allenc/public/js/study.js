/* Student tools. Questions and resources are supplied by the owner. Results,
   saved notes, timers and leave drafts belong to the active student only. */
'use strict';
(function (app) {
  const {state,view,esc,icon,subjectMark,toast,openSheet,closeSheet,load,store,course,subjects,lectures,lecture,subjectName,profile,dayKey,range,link}=app;
  const page=(title,body,back='#/home')=>`${app.header(title,back)}<section class="body-block tool-page">${body}</section>`;
  const button=(label,to,primary=true)=>`<button class="${primary?'primary':'secondary'}" data-go="${esc(to)}">${esc(label)}</button>`;
  const empty=(text,label,to)=>`<div class="empty-box">${app.empty(text)}${label ? button(label,to,false):''}</div>`;
  const title = id => state.ui.tools.find(t=>t.id===id)?.title || 'Practice';
  const ids=()=>new Set(lectures().map(l=>l.id));
  const color=s=>/^#[0-9a-f]{6}$/i.test(s?.color)?s.color:'#206ed1';
  /* Progress across the whole course, and the classes still ahead, nearest first. */
  const progressPanel=()=>{const all=lectures(),done=all.filter(l=>app.watched(l.id)).length;return `<section class="panel intro"><small>YOUR PROGRESS</small><h2>${done} of ${all.length} lectures completed</h2><progress max="${all.length||1}" value="${done}" aria-label="Course progress"></progress>${done&&all.length?`<p>${Math.round(done/all.length*100)}% of your course is done.</p>`:''}</section>`;};
  function comingUp(limit=3){const start=new Date();start.setHours(0,0,0,0);return lectures().filter(l=>l.scheduledAt&&Date.parse(l.scheduledAt)>=start.getTime()).sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt)).slice(0,limit);}
  function courseSubject(s, withDone) {
    const mine=lectures().filter(l=>l.subjectId===s.id), count=mine.length, done=withDone===true?mine.filter(l=>app.watched(l.id)).length:0;
    return `<button class="subject-card" data-go="#/subject/${esc(s.id)}"><span class="subject-pic" style="--hue:${color(s)}">${subjectMark(s)}</span><span><b>${esc(s.name)}</b><small>${count} ${count===1?'lecture':'lectures'}${done?` · ${done} completed`:''}</small></span>${icon('ic_chevron_left','next')}</button>`;
  }
  function lesson(l) {
    const percent=state.progress[l.id]?.percent;
    const status=app.watched(l.id)?'Completed':percent ? `${percent}% watched` : range(l);
    return `<button data-go="#/class/${esc(l.id)}" class="lecture-row">
      <span class="lesson-icon">${icon(app.watched(l.id)?'ic_tick_circle':l.sourceType==='pdf'?'ic_pdf':l.sourceType==='none'?'ic_document':'ic_video_play_bold')}</span>
      <span><small>${esc([subjectName(l),status].filter(Boolean).join(' · '))}</small><b>${esc(l.title)}</b>${l.faculty?`<small>${esc(l.faculty)}</small>`:''}</span>${icon('ic_chevron_left','next')}</button>`;
  }
  const lessonList = rows=>rows.length?`<div class="lesson-list">${rows.map(lesson).join('')}</div>`:app.empty('No lectures to show.');
  function homeLibrary() {
    const last=lecture(state.progress.__last);
    return `<div class="home-library body-block">
      ${last && ids().has(last.id) && !app.watched(last.id) ? `<h2>Continue learning</h2>${lesson(last)}` : ''}
      <div class="shelf-head"><h2>${esc(state.ui.subjectsTitle || 'My subjects')}</h2><button data-go="#/lectures">All lectures ${icon('ic_chevron_left','next')}</button></div>
      <div class="subjects">${subjects().map(courseSubject).join('')}</div>
      ${button('Open my library','#/library',false)}
    </div>`;
  }
  function subjectScreen(id) {
    const subject=subjects().find(s=>s.id===id);
    if (!subject) return page('Subjects',empty('This subject isn’t in your current course.','Browse subjects','#/subjects'));
    const rows=lectures().filter(l=>l.subjectId===id);
    const chapters=state.content.chapters.filter(c=>c.subjectId===id);
    const grouped=chapters.map(c=>{
      const list=rows.filter(l=>l.chapterId===c.id);
      return list.length ? `<h2>${esc(c.title)}</h2>${c.description?`<p class="copy">${esc(c.description)}</p>`:''}${lessonList(list)}` : '';
    }).join('');
    const other=rows.filter(l=>!chapters.some(c=>c.id===l.chapterId));
    return page(subject.name,`<p class="copy">${esc(subject.description)}</p>${grouped}${other.length?`<h2>Classes</h2>${lessonList(other)}`:''}${!rows.length?app.empty('No classes published yet.'):''}`,'#/subjects');
  }
  function searchResults(q, buddy) {
    const query=q.trim().toLowerCase();
    const list=lectures().filter(l=>[l.title,l.description,subjectName(l),l.faculty].join(' ').toLowerCase().includes(query));
    const answers=buddy && query ? questions().filter(x=>[x.prompt,x.reason].join(' ').toLowerCase().includes(query)) : [];
    return `${answers.map(x=>`<details class="panel"><summary>${esc(x.prompt)}</summary><p>${esc(x.options[0])}. ${esc(x.reason)}</p></details>`).join('')}
      ${list.length?lessonList(list):answers.length?'':app.empty('No matches. Try a different topic or subject.')}`;
  }
  function search(buddy) {
    return page(buddy?'Study buddy':'All lectures',`${buddy?`<div class="panel intro">${icon('ic_doubt_v2_selected')}<h2>What are you studying?</h2><p>Find explanations, classes and notes in your course.</p></div>`:''}
      <label class="search">${icon('ui-search')}<input type="search" id="find-lectures" placeholder="${buddy?'Search a concept or question':'Search by subject, faculty or title'}" aria-label="Search lectures"></label>
      <div id="search-results">${searchResults('',buddy)}</div>`);
  }
  function note(l,saved,offline=false) {
    const file = l.notesUrl || (l.sourceType==='pdf' ? l.sourceUrl : '');
    return `<article class="panel note"><small>${esc(l.subject || subjectName(l))}</small><h3>${esc(l.title)}</h3>
      ${l.description?`<p>${esc(l.description)}</p>`:''}
      ${file?link(file,'Open PDF','ic_pdf'):''}
      <div class="note-foot">${!offline ? `<button data-go="#/class/${esc(l.id)}">Class details</button>` : ''}
      <button data-action="save-note" data-id="${esc(l.id)}">${icon(saved?'ui-check':'ui-download')}${saved?'Remove from saved':'Save note'}</button></div></article>`;
  }
  function notes(downloads) {
    const saved=load('saved',{});
    const resources=lectures().filter(l=>l.description || l.notesUrl || (l.sourceType==='pdf' && l.sourceUrl));
    const rows=downloads ? Object.values(saved) : resources;
    const local=lectures().filter(l=>/^\/uploads\//.test(l.sourceUrl)||/^\/uploads\//.test(l.notesUrl));
    const canSave=downloads&&!rows.length?resources.slice(0,3):[];
    return page(downloads?'Downloads':title('notes'),`${downloads?'<p class="copy">Saved notes are kept on this device. External files may need a connection.</p>':''}
      ${rows.map(old=>note(lecture(old.id)||old,!!saved[old.id],!lecture(old.id))).join('')}
      ${downloads && local.length ? `<h2>${app.native?'On this phone':'Course files'}</h2>${lessonList(local)}` : ''}
      ${!rows.length && !(downloads&&local.length)?empty(downloads?'No saved notes yet.':'No notes shared yet.',downloads?'Browse notes':'All lectures',downloads?'#/notes':'#/lectures'):''}
      ${canSave.length?`<h2>Available to save</h2>${canSave.map(l=>note(l,false)).join('')}`:''}`);
  }
  function library() {
    const done=lectures().filter(l=>app.watched(l.id));
    const started=lectures().filter(l=>!app.watched(l.id) && state.progress[l.id]?.percent>0);
    return page('My library',`${progressPanel()}<div class="button-grid">${button('Subjects','#/subjects',false)}${button('All lectures','#/lectures',false)}${button('Saved notes','#/downloads',false)}${button('Revision Notes','#/notes',false)}</div>
      ${started.length?`<h2>In progress</h2>${lessonList(started)}`:''}
      <h2>Completed lectures</h2>${done.length?lessonList(done):app.empty('Mark a lesson complete to see it here.')}`);
  }
  function announcements(name) {
    const news=state.content.announcements, next=comingUp();
    const more=`${next.length?`<h2>Coming up</h2>${lessonList(next)}`:''}<div class="button-grid">${button('Study Planner','#/planner',false)}${button('Your tests','#/your-tests',false)}</div>`;
    return page(name,(news.length?news.map(item=>`<article class="panel"><small>${item.createdAt?esc(new Date(item.createdAt).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})):''}</small><h2>${esc(item.title)}</h2><p>${esc(item.body)}</p></article>`).join(''):app.empty('No new announcements.'))+more);
  }

  // Practice, mini tests, review, and flashcards all use the same question bank.
  const questions=()=>{const allowed=new Set(subjects().map(s=>s.id));return state.ui.questions.filter(q=>allowed.has(q.subjectId));};
  const mistakes=()=>load('mistakes',[]);
  const stats=()=>load('attempts',[]);
  const weekly=()=>stats().filter(a=>a.day>=dayKey(app.monday(new Date()))).length;
  const shuffle=list=>{const out=list.slice();for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;};
  function choices(kind) {
    const wrong=mistakes();
    return questions().filter(q=>kind==='improvement'?wrong.includes(q.id):kind==='pyq'?q.exam:true);
  }
  /* Label and value rows inside a panel. Rows without a value are left out, never filled in. */
  const facts=rows=>rows.filter(([,v])=>v!==undefined && v!==null && v!=='').map(([k,v])=>`<div class="list-line fact"><small>${esc(k)}</small><span>${esc(v)}</span></div>`).join('');
  const count=(n,one)=>`${n} ${one}${n===1?'':one.endsWith('s')?'es':'s'}`;
  const longDay=value=>{const d=new Date(`${value}T12:00:00`);return Number.isFinite(d.getTime())?d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}):String(value||'');};
  function noMistakes() {
    const done=stats(), right=done.filter(a=>a.ok).length, fixed=new Set(done.filter(a=>!a.ok).map(a=>a.id)).size;
    return page(title('improvement'),`${empty('No missed questions to review. Incorrect answers will appear here.','Custom Practice','#/practice')}
      ${done.length?`<div class="panel"><h2>Your practice so far</h2><div>${facts([['Questions answered',done.length],['Answered correctly',`${right} (${Math.round(right/done.length*100)}%)`],['Mistakes resolved',fixed||''],['This week',`${weekly()} / ${state.ui.goal}`]])}</div></div>`:''}
      <div class="panel"><h2>How it works</h2><p>1. A question you miss in practice, a test or flashcards is added here.\n2. Try it again whenever you like.\n3. Answer it correctly once and it leaves the list.</p></div>`);
  }
  function practice(kind) {
    const bank=choices(kind), week=weekly();
    if (!bank.length && kind==='improvement') return noMistakes();
    if (!bank.length) {
      const message=kind==='pyq'?'No previous-year questions have been added to this course.':'No questions available for this course yet.';
      return page(title(kind),empty(message,kind==='practice'?'My library':'Custom Practice',kind==='practice'?'#/library':'#/practice'));
    }
    const goal=state.ui.goal;
    const blurb={practice:'Choose the subjects you want to work on.',improvement:'Retry the questions you missed. A correct answer takes a question off this list.',booster:'Start with a subject to strengthen your recall.',flashcards:'Recall the answer first, then turn the card over to check.',pyq:'Review previous-year questions shared by your faculty.',tests:'Take a short test using questions from your course.'}[kind];
    const list=subjects().map(s=>{
      const subset=bank.filter(q=>q.subjectId===s.id);
      if (!subset.length) return '';
      const missed=subset.filter(q=>mistakes().includes(q.id)).length;
      return `<button class="subject-card" data-action="start-round" data-subject="${esc(s.id)}"><span class="subject-pic" style="--hue:${color(s)}">${subjectMark(s)}</span><span><b>${esc(s.name)}</b><small>${subset.length} ${subset.length===1?'question':'questions'}${missed ? ` · ${missed} to review`:''}</small></span>${icon('ic_chevron_left','next')}</button>`;
    }).join('');
    return page(kind==='tests'?'Tests':title(kind),`<section class="panel intro">
      <small>${kind==='tests'?'COURSE TEST':'THIS WEEK'}</small><h2>${kind==='tests'? `${bank.length} questions` : `${week} / ${goal} questions`}</h2>
      ${kind==='tests'?'':`<progress max="${goal}" value="${Math.min(week,goal)}" aria-label="Weekly goal"></progress>`}
      <p>${blurb}</p><button data-action="start-round" class="primary">${kind==='tests'?'Start test':kind==='flashcards'?'Study all cards':'Start mixed practice'} ${icon('ic_arrow_right')}</button></section>
      <h2>By subject</h2><div class="subjects">${list}</div>
      ${kind==='tests'?`<h2>Test results</h2>${load('scores',[]).map(t=>`<div class="list-line"><span>${esc(t.date)}</span><b>${esc(t.score)} / ${esc(t.count)}</b></div>`).join('')||app.empty('Completed tests will appear here.')}`:''}`);
  }
  let round=null;
  function startRound(subjectId) { return begin({kind:['round','practice-set'].includes(state.page)?'practice':state.page,subjectId}); }
  // exam limits the round to one paper; returns false when the bank has nothing for it.
  function begin({kind,subjectId,exam,label,limit}) {
    let qs=shuffle(choices(kind).filter(q=>(!subjectId||q.subjectId===subjectId) && (!exam||exam.test(q.exam))));
    if (limit) qs=qs.slice(0,limit);
    if (!qs.length) return false;
    round={kind,label,ids:qs.map(q=>q.id),at:0,score:0,chosen:null,options:shuffle(qs[0].options.map((_,i)=>i)),revealed:false};
    app.go('#/round');
    return true;
  }
  app.startRound=begin;
  function currentQuestion(){return round && questions().find(q=>q.id===round.ids[round.at]);}
  function roundPage() {
    if (!round) return practice('practice');
    const main=round.label || (round.kind==='tests'?'Test':title(round.kind));
    const route=`#/${round.kind}`;
    if (round.at>=round.ids.length) return page(main,`<section class="panel intro">${icon('ic_tick_circle')}<h2>${round.score} / ${round.ids.length} correct</h2>
      <p>${round.score===round.ids.length ? 'All correct. Your review list is up to date.' : 'Revisit any missed questions in your Improvement Book.'}</p>
      ${button('Finish',route)}${button('Improvement Book','#/improvement',false)}</section>`,route);
    const q=currentQuestion();
    if (!q) return page(main,empty('This question is no longer available.','Return',route));
    const answered=round.chosen!==null;
    const flash=round.kind==='flashcards';
    const options=round.options.map(i=>`<button class="answer${answered && !i?' correct':answered && round.chosen===i?' wrong':''}" data-action="answer" data-value="${i}" ${answered?'disabled':''}>${esc(q.options[i])}</button>`).join('');
    const reveal=`<div class="panel"><h3>${esc(q.options[0])}</h3><p>${esc(q.reason)}</p></div>`;
    return page(main,`<div class="shelf-head"><b>${esc(subjectName(q))}</b><small>${round.at+1} / ${round.ids.length}</small></div>
      <progress value="${round.at+1}" max="${round.ids.length}" aria-label="Question"></progress>
      <div class="panel question"><small>${esc(q.exam)}</small><h2>${esc(q.prompt)}</h2></div>
      ${flash ? (round.revealed?reveal:'<button class="primary" data-action="reveal">Show answer</button>') : `<div class="answers">${options}</div>`}
      ${flash&&round.revealed&&!answered?'<div class="button-grid"><button class="secondary" data-action="answer" data-value="1">Review again</button><button class="primary" data-action="answer" data-value="0">I knew it</button></div>':''}
      ${answered ? `${flash?'':reveal}<button class="primary" data-action="next-question">${round.at>=round.ids.length-1?'Show result':'Next question'} ${icon('ic_arrow_right')}</button>`:''}`,route);
  }
  function answer(index) {
    const q=currentQuestion();
    if (!q || round.chosen!==null) return;
    round.chosen=index;
    const wrong=new Set(mistakes());
    if (!index) {round.score++;wrong.delete(q.id);} else wrong.add(q.id);
    store('mistakes',Array.from(wrong));
    store('attempts',[...stats(),{id:q.id,ok:!index,day:dayKey(new Date()),at:Date.now()}].slice(-2500));
    if (round.kind==='flashcards') nextQuestion();
    else {
      app.render();
      if (round.kind!=='tests' && app.popQuiz) app.popQuiz({correct:!index,reason:q.reason,score:round.score,answered:round.at+1,last:round.at+1>=round.ids.length});
    }
  }
  function nextQuestion() {
    if (!round || round.chosen===null) return;
    round.at++;round.chosen=null;round.revealed=false;
    if (currentQuestion()) round.options=shuffle(currentQuestion().options.map((_,i)=>i));
    else if (round.kind==='tests') store('scores',[{label:round.label||'Mock test',date:new Date().toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}),count:round.ids.length,score:round.score},...load('scores',[])].slice(0,30));
    app.render();
  }

  // Timers use deadlines rather than a decrementing setInterval so that the
  // countdown stays correct after backgrounding the WebView.
  let interval;
  const timeText = sec => `${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;
  const timerPresets = focus => (focus ? state.ui?.focusPresets : state.ui?.breakPresets) || (focus ? [25,45,60] : [5,10,15]);
  function timerState() {
    const key=`timer-${state.page}`;
    const mins=timerPresets(state.page!=='break-timer')[0];
    const timer=load(key,{total:mins*60,left:mins*60,end:0});
    if (timer.end) timer.left=Math.max(0,Math.ceil((timer.end-Date.now())/1000));
    if (timer.end && !timer.left) {timer.end=0;store(key,timer);}
    return timer;
  }
  function timerScreen(focus) {
    const t=timerState(), opts=timerPresets(focus);
    return page(focus?'ALLEN Focus':'Break',`<div class="timer-panel"><div class="timer-dial" style="--remaining:${t.left/t.total*100}%"><div>${icon(focus?'ic_allen_selected':'ic_break_filled')}<b id="time-left">${timeText(t.left)}</b><small>${t.left ? focus?'Focus session':'Rest your eyes' : 'Session complete'}</small></div></div>
      <div class="timer-options">${opts.map(m=>`<button class="seg-btn ${m*60===t.total?'active':''}" data-action="duration" data-mins="${m}">${m} min</button>`).join('')}</div>
      <div class="button-grid"><button class="secondary" data-action="restart">Reset</button><button class="primary" data-action="run-timer">${t.end?'Pause':t.left!==t.total&&t.left?'Resume':'Start'}</button></div>
      <button class="text-button" data-go="${focus?'#/break-timer':'#/focus'}">${focus?'Take a break':'Start a focus session'}</button></div>`);
  }
  function timerAction(action,btn) {
    const t=timerState();
    if (action==='duration') t.total=Number(btn.dataset.mins)*60;
    if (action==='run-timer') {
      if (!t.left) t.left=t.total;
      t.end=t.end ? 0 : Date.now()+t.left*1000;
    } else { t.left=t.total; t.end=0; }
    store(`timer-${state.page}`,t);app.render();
  }
  function bind() {
    if (view.querySelector('#find-lectures')) view.querySelector('#find-lectures').oninput=e=>{
      view.querySelector('#search-results').innerHTML=searchResults(e.target.value,state.page==='buddy');
    };
    if (view.querySelector('#time-left') && timerState().end) interval=setInterval(()=>{
      const t=timerState();
      if (!t.left) {app.render();return;}
      view.querySelector('#time-left').textContent=timeText(t.left);
      view.querySelector('.timer-dial').style.setProperty('--remaining',`${t.left/t.total*100}%`);
    },500);
    const leave=view.querySelector('#leave-form');
    if (leave) leave.onsubmit=e=>{
      e.preventDefault();
      const data=Object.fromEntries(new FormData(leave));
      store('leaves',[data,...load('leaves',[])]);app.render();
    };
    const report=view.querySelector('#report-form');
    if (report) report.onsubmit=e=>{
      e.preventDefault();
      const body=String(new FormData(report).get('description')).trim();
      if (!body) return;
      store('reports',[{body,when:dayKey(new Date())},...load('reports',[])].slice(0,20));
      if (supportEmail()) location.href=mail('Study app issue',withFacts(body));
      else share('Report an issue',withFacts(body));
      app.render();
    };
  }
  const supportEmail = () => /^[^\s?&@]+@[^\s?&@]+\.[^\s?&@]+$/.test(state.ui.supportEmail) ? state.ui.supportEmail : '';
  const mail = (title,text)=>`mailto:${encodeURIComponent(supportEmail()).replace('%40','@')}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`;
  function personal() {
    const p=profile();
    const rows=[['Name',p.name],['Phone',p.phone],['Email',p.email],['Course',p.batch],['Mode',course().mode]];
    return page('Personal details',`<div class="panel">${rows.filter(([,v])=>v).map(([k,v])=>`<div class="list-line"><small>${k}</small><span>${esc(v)}</span></div>`).join('')}</div><button class="secondary" data-action="change-course">Change course</button>`,'#/profile');
  }
  // What was planned on a day, so a leave record says what there is to catch up on.
  const classesOn=value=>{const d=new Date(`${value}T12:00:00`);return Number.isFinite(d.getTime())?app.scheduled(d):[];};
  function leaves() {
    const list=load('leaves',[]), month=dayKey(new Date()).slice(0,7);
    return page('My leaves',`<form class="panel" id="leave-form"><h2>Record a leave</h2><p>${esc(state.ui.leaveNote || 'Keep a personal record on this device. Contact your mentor for approval.')}</p>
      <label>Date<input name="date" type="date" value="${dayKey(new Date())}" required></label>
      <label>Reason<input name="reason" maxlength="160" required></label><button type="submit" class="primary">Save leave</button></form>
      ${list.length?`<div class="panel"><h2>Summary</h2><div>${facts([['Leaves recorded',list.length],['This month',list.filter(l=>String(l.date).startsWith(month)).length]])}</div></div>`:''}
      ${list.map((l,i)=>{const missed=classesOn(l.date);return `<div class="panel"><div class="list-line"><b>${esc(longDay(l.date))}</b><button data-action="delete-leave" data-index="${i}">Remove</button></div><p>${esc(l.reason)}</p>${missed.length?`<small>${count(missed.length,'class')} on this day: ${esc([...new Set(missed.map(subjectName))].join(', '))}</small><button class="text-button" data-go="#/planner?date=${esc(l.date)}">Open this day</button>`:''}${supportEmail()?`<a class="text-button" href="${esc(mail('Leave request',l.date+' · '+l.reason))}">Email mentor</a>`:''}</div>`;}).join('')}`,'#/profile');
  }
  function help() {
    const faqs = state.ui.faqs || [], w = state.ui.wellbeing || {}, phone = String(w.mentorPhone || '').replace(/[^+\d]/g,'');
    return page('Help & Support',`<div class="panel"><p>${esc(state.content.settings.support || 'Contact your mentor for course support.')}</p>
      ${supportEmail()?`<a class="text-button" href="${esc(mail('Study help',''))}">${esc(supportEmail())}</a>`:''}</div>
      ${w.mentorName?`<div class="panel"><small>${esc(w.mentorRole || 'Your mentor')}</small><h2>${esc(w.mentorName)}</h2>${w.mentorNote?`<p>${esc(w.mentorNote)}</p>`:''}${phone?`<a class="text-button" href="tel:${esc(phone)}">Call ${esc(w.mentorName)}</a>`:''}</div>`:''}
      ${faqs.length?'<h2>Common questions</h2>':''}
      ${faqs.map(f=>`<details class="panel"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
      ${button('Ask Allie a doubt','#/doubts')}${button('Report an issue','#/report-an-issue',false)}`,'#/profile');
  }
  function orders() {
    const batches=state.ui.personalDetails?.batches || [], names=subjects().map(s=>s.name).join(', ');
    return page('Order details',`<div class="panel"><small>${esc(state.ui.enrolledBadge || 'ENROLLED STUDENT')}</small><h2>${esc(profile().batch)}</h2><p>${esc(course().mode)}</p><p>${esc(state.ui.order || 'There are no orders on file for this course.')}</p>${names?`<div>${facts([['Subjects',names]])}</div>`:''}</div>
      ${batches.length?'<h2>Your batches</h2>':''}
      ${batches.map(b=>`<div class="panel"><small>${esc(b.tag)}</small><h2>${esc(b.program)}</h2><div>${facts([['Batch name',b.batchName],['Batch timing',b.timing],['Valid till',b.validTill],['Form ID',b.formId]])}</div></div>`).join('')}
      ${button('Personal details','#/personal-details',false)}${button('Help & Support','#/help-support',false)}`,'#/profile');
  }
  /* Facts a mentor needs to look into a problem. The screen lists them before anything is shared. */
  const reportFacts=()=>[['App version',state.ui.appVersion],['Course',profile().batch],['Device',/Android [\d.]+|iPhone OS [\d_]+|Windows|Mac OS X|Linux/.exec(navigator.userAgent)?.[0].replace(/_/g,'.')],['Screen',`${window.innerWidth} × ${window.innerHeight}, ${state.theme} theme`]];
  const withFacts=body=>`${body}\n\n${reportFacts().filter(([,v])=>v).map(([k,v])=>`${k}: ${v}`).join('\n')}`;
  function report() {
    return page('Report an issue',`<form class="panel" id="report-form"><label>What went wrong?<textarea name="description" rows="5" maxlength="1200" required></textarea></label>
      <p>Save a copy here and ${supportEmail()?'open your email app to contact support':'share the report with your mentor'}.</p><button class="primary">Save &amp; ${supportEmail()?'email':'share'}</button></form>
      <div class="panel"><h2>Sent with your report</h2><div>${facts(reportFacts())}</div><p>Nothing else is added. Your answers, doubts and files are never included.</p></div>
      ${load('reports',[]).map((r,i)=>`<div class="panel"><small>${esc(r.when)} · Saved report</small><p>${esc(r.body)}</p><button class="text-button" data-action="share-report" data-index="${i}">Share</button></div>`).join('')}`,'#/profile');
  }
  async function share(title,text) {
    try {
      if (navigator.share) {await navigator.share({title,text});return;}
      await navigator.clipboard.writeText(text);toast('Copied to clipboard');
    } catch(error) {
      if (error.name!=='AbortError') openSheet(title,`<label>Copy this message<textarea readonly>${esc(text)}</textarea></label>`);
    }
  }
  function screen(id,key) {
    switch(id) {
      case 'notes':case 'downloads':return notes(id==='downloads');
      case 'library':return library();
      case 'subjects':return page('My subjects',`${progressPanel()}<div class="subjects">${subjects().map(s=>courseSubject(s,true)).join('')}</div>${button('Open my library','#/library',false)}`);
      case 'subject':return subjectScreen(key);
      case 'search':case 'lectures':case 'buddy':return search(id==='buddy');
      case 'practice':case 'improvement':case 'booster':case 'tests':case 'pyq':case 'flashcards':return practice(id);
      case 'round':return roundPage();
      case 'focus':case 'break-timer':return timerScreen(id==='focus');
      case 'whats-new':return announcements("What's New");
      case 'notifications':return announcements('Notifications');
      case 'noticeboard':return announcements('Noticeboard');
      case 'personal-details':return personal();
      case 'my-leaves':return leaves();
      case 'order-details':return orders();
      case 'report-an-issue':return report();
      case 'help-support':return help();
      default:return page('Page unavailable',button('Return home','#/home'));
    }
  }
  function handle(action,btn) {
    switch(action) {
      case 'save-note': {
        const saved=load('saved',{}),id=btn.dataset.id,l=lecture(id);
        if (saved[id]) delete saved[id];
        else if (l) saved[id]={id:l.id,title:l.title,subject:subjectName(l),description:l.description,notesUrl:l.notesUrl || (l.sourceType==='pdf'?l.sourceUrl:'')};
        store('saved',saved);
        if (state.page==='downloads') app.render();
        else btn.closest('.note').outerHTML=note(l,!!saved[id]);
        toast(saved[id]?'Note saved in Downloads':'Removed from saved notes');break;
      }
      case 'start-round':startRound(btn.dataset.subject);break;
      case 'answer':answer(Number(btn.dataset.value));break;
      case 'reveal':round.revealed=true;app.render();break;
      case 'next-question':nextQuestion();break;
      case 'duration':case 'restart':case 'run-timer':timerAction(action,btn);break;
      case 'focus':if (state.ui.focusUrl) {if(!app.external(state.ui.focusUrl)) window.open(state.ui.focusUrl,'_blank','noopener');} else app.go('#/focus');break;
      case 'delete-leave':store('leaves',load('leaves',[]).filter((_,i)=>i!==Number(btn.dataset.index)));app.render();break;
      case 'share-report':return share('Report an issue',withFacts(load('reports',[])[Number(btn.dataset.index)].body));
      case 'refer':return share('Refer a Friend',state.ui.referMessage || `Join my ${course().exam} course on ${state.content.settings.appName}. ${!app.native?location.origin+'/':state.session?.account?'Ask me for the app, then create your own account.':'Ask your mentor for the app and access code.'}`);
    }
  }
  app.tools={screen,homeLibrary,handle,bind,dispose(){clearInterval(interval);},reset(){round=null;clearInterval(interval);}};
})(window.StudyApp);
