/* Editor for the same study settings document on Node, Android and Next. */
(function () {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;',"'":'&#39;'})[c]);
  const id = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), n=>n.toString(16).padStart(2,'0')).join('');
  const field = (label,name,value,length=64,attrs='')=>`<label class="editor-field"><span>${label}</span><input class="input" name="${name}" value="${esc(value)}" maxlength="${length}" ${attrs}/></label>`;
  const check=(label,name,selected,value='1')=>`<label class="check-option"><input type="checkbox" name="${name}" value="${esc(value)}" ${selected?'checked':''}>${esc(label)}</label>`;
  const remove='<button type="button" class="btn btn-danger btn-sm" data-editor="remove">Remove</button>';
  const card=(title,body)=>`<section class="card"><div class="card-head"><h2>${title}</h2></div><div class="card-body">${body}</div></section>`;
  const add=(what,label)=>`<button type="button" class="btn btn-ghost" data-editor="${what}">+ ${label}</button>`;
  let selected='enrollment';
  window.StudentEditor = function mount(container, data, save, toast) {
    const ui=window.AllenCatalog.read(data.settings.workspace);
    const subjectOptions = selectedId => data.subjects.map(s=>`<option value="${esc(s.id)}" ${s.id===selectedId?'selected':''}>${esc(s.name)}</option>`).join('');
    const course = c=>`<div class="editor-item" data-course>
      <div class="field-row-3">${field('Class','grade',c.grade,16,'required')}${field('Exam','exam',c.exam,32,'required')}${field('Mode','mode',c.mode,28)}</div>
      <div class="check-list">${data.subjects.map(s=>check(s.name,'subjects',c.subjects.includes(s.id),s.id)).join('')}</div>
      <div>${remove}</div></div>`;
    const question = q=>`<details class="editor-item" data-question="${esc(q.id)}" ${q.prompt ? '' : 'open'}>
      <summary>${esc(q.prompt || 'New question')}</summary>
      <div class="question-fields"><div class="field-row">
      <label class="editor-field"><span>Subject</span><select name="subject" class="select" required>${subjectOptions(q.subjectId)}</select></label>
      ${field('Exam & year (for PYQ zone)','exam',q.exam,64,'placeholder="Optional"')}</div>
      ${field('Question','prompt',q.prompt,600,'required')}
      <div class="field-row">${field('Correct answer','answer',q.options[0],240,'required')}${field('Alternative 1','option1',q.options[1],240,'required')}</div>
      <div class="field-row">${field('Alternative 2','option2',q.options[2],240)}${field('Alternative 3','option3',q.options[3],240)}</div>
      <label class="editor-field"><span>Explanation</span><textarea name="reason" class="textarea" maxlength="600">${esc(q.reason)}</textarea></label>
      <div>${remove}</div></div></details>`;
    const actions=ui.tools.map((t,i)=>`<div class="tool-edit" data-tool="${t.id}">
      <span class="tool-art" style="background-position-x:${-34*i}px"></span>
      ${field('Label','title',t.title,32,'required')}${check('Show','visible',t.visible)}${check('NEW','badge',t.badge)}</div>`).join('');
    container.innerHTML=`<form id="student-settings" novalidate>
      <div class="editor-switch">${[['enrollment','Enrollment'],['home','Home'],['questions','Questions']].map(([key,label])=>`<button type="button" data-pane="${key}">${label}</button>`).join('')}</div>
      <div data-panel="enrollment">
      ${card('Student card',`<p>These details are visible to everyone with student access. A signed-in name takes priority over the default name.</p>
        <div class="field-row">${field('Default name','name',ui.name,60)}${field('Phone','phone',ui.phone,30)}</div>
        ${field('Profile email','email',ui.email,120)}${field('Order details','order',ui.order,500)}
        <div class="field-row">${field('Support address','supportEmail',ui.supportEmail,120,'type="email"')}${field('ALLEN Focus URL','focusUrl',ui.focusUrl,600,'type="url" placeholder="Use built-in focus timer"')}</div>`)}
      ${card('Courses',`<p>The first course is selected by default. Leave subject boxes clear to include the entire published catalog.</p><div id="editor-courses">${ui.courses.map(course).join('')}</div><div>${add('course','Add course')}</div>`)}
      </div>
      <div data-panel="home">
      ${card('Quick Actions',`<p>Control the seven home shortcuts and their NEW ribbons. Hiding Custom Practice also hides the practice banner.</p>${actions}`)}
      ${card('Practice banner',`${field('Weekly question target','goal',ui.goal,3,'type="number" min="1" max="999" required')}
        <div class="field-row">${field('Headline','slogan',ui.slogan,32,'required')}${field('Button text','cta',ui.cta,22,'required')}</div>`)}
      </div>
      <div data-panel="questions">
      ${card('Question bank',`<p>Questions feed practice, tests, flashcards and review. Enter the exam and year to include a question in PYQ zone.</p>
        <div id="editor-bank">${ui.questions.map(question).join('')}</div><div>${add('question','Add question')}</div>`)}
      </div>
      <div class="editor-save"><button type="submit" class="btn btn-primary">Save student app</button></div>
    </form>`;
    const form=container.querySelector('form');
    const all=(scope,selector)=>Array.from(scope.querySelectorAll(selector));
    const value=(scope,name)=>scope.querySelector(`[name="${name}"]`).value.trim();
    function changePane(key) {
      selected=key;
      all(form,'[data-pane]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pane===key)));
      all(form,'[data-panel]').forEach(s=>s.hidden=s.dataset.panel!==key);
    }
    changePane(selected);
    form.addEventListener('click',e=>{
      const btn=e.target.closest('button'); if (!btn) return;
      if (btn.dataset.pane) return changePane(btn.dataset.pane);
      if (btn.dataset.editor==='remove') {
        const item=btn.closest('.editor-item');
        if (item.hasAttribute('data-course')&&all(form,'[data-course]').length===1) return toast('Keep at least one course.','error');
        item.remove();
      }
      if (btn.dataset.editor==='course') {
        const parent=form.querySelector('#editor-courses');
        if(parent.children.length>=30) return toast('Up to 30 courses are supported.','error');
        parent.insertAdjacentHTML('beforeend',course({grade:'',exam:'',mode:'Classroom',subjects:[]}));
        parent.lastElementChild.querySelector('input').focus();
      }
      if (btn.dataset.editor==='question') {
        if (!data.subjects.length) return toast('Add a subject first.','error');
        const parent=form.querySelector('#editor-bank');
        if (parent.children.length>=500) return toast('This question bank has 500 questions.','error');
        parent.insertAdjacentHTML('beforeend',question({id:id(),options:[]}));
        parent.lastElementChild.querySelector('[name=prompt]').focus();
      }
    });
    form.onsubmit=async e=>{
      e.preventDefault();
      const invalid=all(form,'input,select,textarea').find(f=>!f.checkValidity() || f.required && !f.value.trim());
      if (invalid) {
        changePane(invalid.closest('[data-panel]').dataset.panel);
        const details=invalid.closest('details'); if (details) details.open=true;
        invalid.focus();invalid.reportValidity();toast('Check the highlighted field.','error');return;
      }
      const config={};
      for(const key of ['name','phone','email','order','supportEmail','focusUrl','goal','slogan','cta']) config[key]=value(form,key);
      if (config.focusUrl && !/^https:\/\//i.test(config.focusUrl)) return toast('Use an HTTPS address for ALLEN Focus.','error');
      config.courses=all(form,'[data-course]').map(c=>({grade:value(c,'grade'),exam:value(c,'exam'),mode:value(c,'mode'),subjects:all(c,'input:checked').map(x=>x.value)}));
      config.tools=all(form,'[data-tool]').map(t=>({id:t.dataset.tool,title:value(t,'title'),visible:t.querySelector('[name=visible]').checked,badge:t.querySelector('[name=badge]').checked}));
      config.questions=all(form,'[data-question]').map(q=>({id:q.dataset.question,subjectId:value(q,'subject'),prompt:value(q,'prompt'),exam:value(q,'exam'),reason:value(q,'reason'),options:['answer','option1','option2','option3'].map(n=>value(q,n)).filter(Boolean)}));
      const button=form.querySelector('[type=submit]');
      button.disabled=true;
      try { await save(config);toast('Student app saved'); }
      catch(err) { toast(err.message,'error'); }
      finally { button.disabled=false; }
    };
  };
})();
