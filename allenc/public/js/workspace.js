/* Editor for the single study settings document on Node, Android and Next. */
(function () {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const id = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), n => n.toString(16).padStart(2, '0')).join('');
  const field = (label, name, value, length = 64, attrs = '') => `<label class="editor-field"><span>${label}</span><input class="input" name="${name}" value="${esc(value)}" maxlength="${length}" ${attrs}/></label>`;
  const check = (label, name, selected, value = '1') => `<label class="check-option"><input type="checkbox" name="${name}" value="${esc(value)}" ${selected ? 'checked' : ''}>${esc(label)}</label>`;
  const moveBtns = '<button type="button" class="btn btn-ghost btn-sm" data-editor="up" title="Move up">↑</button><button type="button" class="btn btn-ghost btn-sm" data-editor="down" title="Move down">↓</button>';
  const remove = '<button type="button" class="btn btn-danger btn-sm" data-editor="remove">Remove</button>';
  const card = (title, body, extra = '') => `<section class="card" style="margin-bottom:16px"><div class="card-head"><h2>${title}</h2>${extra ? `<span class="spacer"></span>${extra}` : ''}</div><div class="card-body">${body}</div></section>`;
  const add = (what, label) => `<button type="button" class="btn btn-ghost btn-sm" data-editor="${what}">+ ${label}</button>`;
  let selected = 'enrollment';

  window.StudentEditor = function mount(container, data, save, toast, initialPane) {
    if (initialPane) selected = initialPane;
    const cat = window.AllenCatalog;
    const ui = cat.read(data.settings.workspace);
    const subjectOptions = selectedId => data.subjects.map(s => `<option value="${esc(s.id)}" ${s.id === selectedId ? 'selected' : ''}>${esc(s.name)}</option>`).join('');

    const course = c => `<div class="editor-item" data-course>
      <div class="field-row-3">${field('Class', 'grade', c.grade, 16, 'required')}${field('Exam', 'exam', c.exam, 32, 'required')}${field('Mode', 'mode', c.mode, 28)}</div>
      <div class="check-list">${data.subjects.map(s => check(s.name, 'subjects', c.subjects.includes(s.id), s.id)).join('')}</div>
      <div class="editor-item-actions">${moveBtns}<button type="button" class="btn btn-ghost btn-sm" data-editor="dup-course">Duplicate</button>${remove}</div></div>`;

    const question = q => `<details class="editor-item" data-question="${esc(q.id)}" ${q.prompt ? '' : 'open'}>
      <summary><span class="q-sum-text">${esc(q.prompt || 'New question')}</span>${q.exam ? `<span class="chip" style="margin-left:8px">${esc(q.exam)}</span>` : ''}</summary>
      <div class="question-fields"><div class="field-row">
      <label class="editor-field"><span>Subject</span><select name="subject" class="select" required>${subjectOptions(q.subjectId)}</select></label>
      ${field('Exam & year (for PYQ zone)', 'exam', q.exam, 64, 'placeholder="Optional, e.g. JEE Mains 2025"')}</div>
      ${field('Question', 'prompt', q.prompt, 600, 'required')}
      <div class="field-row">${field('Correct answer', 'answer', q.options[0], 240, 'required')}${field('Alternative 1', 'option1', q.options[1], 240, 'required')}</div>
      <div class="field-row">${field('Alternative 2', 'option2', q.options[2], 240)}${field('Alternative 3', 'option3', q.options[3], 240)}</div>
      <label class="editor-field"><span>Explanation</span><textarea name="reason" class="textarea" maxlength="600">${esc(q.reason)}</textarea></label>
      <div class="editor-item-actions">${moveBtns}<button type="button" class="btn btn-ghost btn-sm" data-editor="dup-question">Duplicate</button>${remove}</div></div></details>`;

    const faqRow = f => `<div class="editor-item" data-faq>
      ${field('Question', 'faq_q', f.q, 160, 'required')}
      <label class="editor-field"><span>Answer</span><textarea name="faq_a" class="textarea" maxlength="600" required>${esc(f.a)}</textarea></label>
      <div class="editor-item-actions">${moveBtns}${remove}</div></div>`;

    const htuRow = h => `<details class="editor-item" data-htu="${esc(h.id)}">
      <summary><span class="chip" style="margin-right:8px">${esc(h.id)}</span><b>${esc(h.title)}</b></summary>
      <div class="question-fields">
        <div class="field-row-3">
          ${field('Label', 'htu_title', h.title, 28, 'required')}
          ${field('Destination hash', 'htu_target', h.target, 60, 'required placeholder="#/practice"')}
          ${field('Ring hex colour', 'htu_color', h.color, 10, 'placeholder="#3B82F6"')}
        </div>
        ${field('Walkthrough summary', 'htu_summary', h.summary, 240, 'required')}
        ${field('Pro tip', 'htu_tip', h.tip, 180, 'required')}
        <div class="editor-item-actions">${moveBtns}</div>
      </div></details>`;

    const actions = ui.tools.map((t, i) => {
      const artIdx = cat.toolArt?.[t.id] ?? i;
      return `<div class="tool-edit editor-item" data-tool="${esc(t.id)}">
        <span class="tool-art" style="background-position-x:${-34 * artIdx}px"></span>
        ${field('Label', 'title', t.title, 32, 'required')}
        ${check('Show', 'visible', t.visible)}
        ${check('NEW', 'badge', t.badge)}
        <span class="tool-move">${moveBtns}</span></div>`;
    }).join('');

    const profileRows = ui.profileItems.map(p => {
      const meta = cat.profileMeta?.[p.id] || { label: p.id };
      return `<div class="tool-edit editor-item" data-profile-item="${esc(p.id)}">
        <span class="chip mono" style="justify-self:start">${esc(meta.label)}</span>
        ${field('Label shown on Profile', 'plabel', p.label, 40, 'required')}
        ${check('Show', 'pvisible', p.visible)}
        <span class="tool-move">${moveBtns}</span></div>`;
    }).join('');

    const centerOptions = [
      ['doubts', 'Your doubts (Allie AI)'],
      ['ask', 'Ask a doubt directly'],
      ['buddy', 'Study buddy (library search)'],
      ['practice', 'Custom Practice'],
    ].map(([val, label]) => `<option value="${val}" ${ui.centerTarget === val ? 'selected' : ''}>${label}</option>`).join('');

    const fPresets = [0, 1, 2].map(i => ui.focusPresets[i] || [25, 45, 60][i]);
    const bPresets = [0, 1, 2].map(i => ui.breakPresets[i] || [5, 10, 15][i]);
    const pd = ui.personalDetails || {};
    const wb = ui.wellbeing || {};
    const ref = ui.referral || {};
    const tab = ui.tabletPromo || {};

    const batchRow = b => `<div class="editor-item" data-batch>
      <div class="field-row">${field('Program title', 'b_program', b.program, 140, 'required')}${field('Tag (Mentorship / Regular)', 'b_tag', b.tag, 24, 'required')}</div>
      <div class="field-row-3">${field('Batch timing', 'b_timing', b.timing, 40)}${field('Batch name', 'b_name', b.batchName, 60)}${field('Valid till', 'b_valid', b.validTill, 32)}</div>
      <div class="field-row">${field('Form Id', 'b_form', b.formId, 40)}<div class="editor-item-actions" style="align-self:end">${moveBtns}${remove}</div></div></div>`;

    const ongoingRow = o => `<div class="editor-item" data-ongoing>
      <div class="field-row">${field('Chapter / Topic title', 'o_title', o.title, 120, 'required')}<label class="editor-field"><span>Subject</span><select name="o_subject" class="select">${subjectOptions(o.subjectId)}</select></label></div>
      <div class="editor-item-actions">${moveBtns}${remove}</div></div>`;

    const noticeFileRow = a => `<div class="editor-item" data-nfile style="padding:10px;display:grid;gap:8px">
      <div class="field-row">
        ${field('PDF chip label (e.g. JEE-Main-2027-Guide.pdf)', 'nf_name', a.name || '', 80)}
        <div class="upload-row" style="align-items:end;gap:8px">
          <div style="flex:1;min-width:140px">${field('PDF URL (optional)', 'nf_url', a.url || '', 500, 'placeholder="/uploads/… or https://…"')}</div>
          ${window.ALLEN_NATIVE ? '' : `<label class="btn btn-ghost btn-sm file-btn">Upload PDF<input type="file" accept="application/pdf" data-source="notice"/></label>`}
          <button type="button" class="btn btn-danger btn-sm" data-editor="remove-nfile">×</button>
        </div>
      </div></div>`;

    const noticeRow = n => `<details class="editor-item" data-notice="${esc(n.id)}" ${n.title ? '' : 'open'}>
      <summary><span class="n-sum">${esc(n.title || 'New notice')}</span>${n.important ? '<span class="chip ok" style="margin-left:8px">IMPORTANT</span>' : ''}</summary>
      <div class="question-fields">
        <div class="field-row-3">
          <label class="editor-field"><span>Category</span><select name="n_cat" class="select"><option ${n.category === 'Announcements' ? 'selected' : ''}>Announcements</option><option ${n.category === 'General' ? 'selected' : ''}>General</option></select></label>
          ${field('Short date (e.g. 28 Feb)', 'n_date', n.dateLabel, 24, 'required')}
          <div style="align-self:end">${check('IMPORTANT pill', 'n_imp', n.important)}</div>
        </div>
        ${field('Notice title', 'n_title', n.title, 180, 'required')}
        <label class="editor-field"><span>Summary</span><textarea name="n_body" class="textarea" maxlength="800">${esc(n.body)}</textarea></label>
        <div style="display:grid;gap:8px">
          <b style="font-size:12px">PDF Attachments (${(n.attachments || []).length})</b>
          <div data-notice-files style="display:grid;gap:8px">${(n.attachments || []).map(noticeFileRow).join('')}</div>
          <div><button type="button" class="btn btn-ghost btn-sm" data-editor="add-nfile">+ Add PDF attachment</button></div>
        </div>
        <div class="editor-item-actions">${moveBtns}<button type="button" class="btn btn-ghost btn-sm" data-editor="dup-notice">Duplicate</button>${remove}</div>
      </div></details>`;

    const testRow = t => `<details class="editor-item test-item" data-test="${esc(t.id)}" ${t.title ? '' : 'open'}>
      <summary><span class="t-sum">${esc(t.title)} · ${esc(t.dateLabel)}</span><span class="chip">${esc(({ attempted: 'Attempted', missed: 'Missed', upcoming: 'Upcoming' })[t.status] || t.status)}</span></summary>
      <div class="question-fields">
        ${window.TestEditor.html(t)}
        <div class="editor-item-actions" style="padding-top:8px;border-top:1px solid var(--line)">
          ${moveBtns}
          <button type="button" class="btn btn-ghost btn-sm" data-editor="dup-test">Duplicate test</button>
          ${remove}
        </div>
      </div></details>`;

    container.innerHTML = `<form id="student-settings" novalidate>
      <div class="editor-switch">${[['enrollment', 'Enrollment'], ['home', 'Home & Nav'], ['profile', 'Profile & Support'], ['blueprint', 'Tests & Mentor'], ['questions', 'Questions']].map(([key, label]) => `<button type="button" data-pane="${key}">${label}</button>`).join('')}</div>

      <div data-panel="enrollment">
        ${card('Student card', `<p>These details are visible to everyone with student access. A signed-in name takes priority over the default name.</p>
          <div class="field-row">${field('Default name', 'name', ui.name, 60)}${field('Phone', 'phone', ui.phone, 30)}</div>
          <div class="field-row">${field('Profile email', 'email', ui.email, 120)}${field('Enrolled badge text', 'enrolledBadge', ui.enrolledBadge, 32, 'required')}</div>
          <div class="field-row">${field('Order details', 'order', ui.order, 500)}${field('App version footer', 'appVersion', ui.appVersion || '6.27.2', 16)}</div>
          <div class="field-row">${field('Support address', 'supportEmail', ui.supportEmail, 120, 'type="email"')}${field('ALLEN Focus URL', 'focusUrl', ui.focusUrl, 600, 'type="url" placeholder="Use built-in focus timer"')}</div>`)}
        ${card('Personal & Parent Details', `<p>Default Student Details and Parent Details shown on the Personal Details screen.</p>
          <div class="field-row-3">${field('Gender', 'pd_gender', pd.gender, 20)}${field('Blood Group', 'pd_blood', pd.bloodGroup, 10)}${field('Date of Birth', 'pd_dob', pd.dob, 24)}</div>
          <div class="field-row">${field('Parent name', 'pd_pname', pd.parentName, 80)}${field('Parent contact', 'pd_pphone', pd.parentPhone, 30)}</div>`)}
        ${card('Batch details', `<p>Mentorship and Regular batch cards on Personal Details.</p><div id="editor-batches">${(pd.batches || []).map(batchRow).join('')}</div><div style="margin-top:10px">${add('batch', 'Add batch')}</div>`)}
        ${card('Courses', `<p>The first course is selected by default. Reorder with ↑/↓ or leave subject boxes clear to include the entire published catalog.</p><div id="editor-courses">${ui.courses.map(course).join('')}</div><div style="margin-top:10px">${add('course', 'Add course')}</div>`)}
      </div>

      <div data-panel="home">
        ${card('Home sections & headings', `<p>Toggle individual sections on the Home screen and customize their headings.</p>
          <div class="field-row">
            ${field("Top pill text (What's New)", 'whatsNewLabel', ui.whatsNewLabel, 24, 'required')}
            ${field('Quick Actions heading', 'quickTitle', ui.quickTitle, 32, 'required')}
          </div>
          <div class="field-row">
            ${field('Schedule heading', 'scheduleTitle', ui.scheduleTitle, 32, 'required')}
            ${field('Subjects shelf heading', 'subjectsTitle', ui.subjectsTitle, 32, 'required')}
          </div>
          <div class="check-list" style="margin-top:8px">
            ${check("Show What's New pill & drawer", 'showWhatsNew', ui.showWhatsNew)}
            ${check('Show Practice hero banner', 'showHero', ui.showHero)}
            ${check('Show Schedule section', 'showSchedule', ui.showSchedule)}
            ${check('Show Your Tests widget', 'showTestsWidget', ui.showTestsWidget)}
            ${check('Show How to use carousel', 'showHowToUse', ui.showHowToUse)}
            ${check('Show Referral & Tablet banners', 'showPromoBanners', ui.showPromoBanners)}
            ${check('Show Home library & subjects', 'showHomeLibrary', ui.showHomeLibrary)}
          </div>`)}
        ${card('Study tab · Ongoing Topics', `<p>Topics pinned at the top of the Study tab.</p><div id="editor-ongoing">${(ui.ongoingTopics || []).map(ongoingRow).join('')}</div><div style="margin-top:10px">${add('ongoing', 'Add ongoing topic')}</div>`)}
        ${card('How to use ALLEN app stories', `<p>Customize or reorder the 8 walkthrough story circles on Home.</p><div id="editor-htu">${(ui.howToUse || []).map(htuRow).join('')}</div>`)}
        ${card('Referral & Learning Tablet banners', `<div class="field-row">${field('Referral headline', 'ref_head', ref.headline, 60)}${field('Referral ribbon', 'ref_ribbon', ref.ribbon, 30)}</div>
          <div class="field-row">${field('You win reward', 'ref_you', ref.youWin, 60)}${field('They win reward', 'ref_they', ref.theyWin, 60)}</div>
          <div class="field-row">${field('Tablet banner title', 'tab_title', tab.title, 50)}${field('Tablet subtitle', 'tab_sub', tab.subtitle, 80)}</div>
          ${field('Tablet 4 features (comma-separated)', 'tab_features', (tab.features || []).join(', '), 180)}
          <div class="field-row">${field('Tablet CTA', 'tab_cta', tab.cta, 24)}${field('Tablet link (optional HTTPS)', 'tab_url', tab.url, 500)}</div>`)}
        ${card('Quick Actions', `<p>Rename, show/hide, toggle NEW ribbons and reorder the seven home shortcuts. Icons stay matched to each tool.</p><div id="editor-tools">${actions}</div>`)}
        ${card('Practice banner', `<div class="field-row">${field('Weekly question target', 'goal', ui.goal, 3, 'type="number" min="1" max="999" required')}${field('Kicker override (optional)', 'heroKicker', ui.heroKicker, 32, 'placeholder="Uses Custom Practice label"')}</div>
          <div class="field-row">${field('Headline', 'slogan', ui.slogan, 32, 'required')}${field('Button text', 'cta', ui.cta, 22, 'required')}</div>`)}
        ${card('Bottom navigation bar', `<p>Customize the four tab labels and the floating center button.</p>
          <div class="field-row">
            ${field('Home tab label', 'nav_home', ui.navLabels.home, 14, 'required')}
            ${field('Study tab label', 'nav_planner', ui.navLabels.planner, 14, 'required')}
          </div>
          <div class="field-row">
            ${field('Tests tab label', 'nav_tests', ui.navLabels.tests, 14, 'required')}
            ${field('Break tab label', 'nav_break', ui.navLabels.break, 14, 'required')}
          </div>
          <div class="field-row">
            <label class="editor-field"><span>Center button opens</span><select name="centerTarget" class="select">${centerOptions}</select></label>
            ${field('Center badge text', 'allieNavBadgeText', ui.allieNavBadgeText, 8, 'required')}
          </div>
          <div class="check-list" style="margin-top:8px">${check('Show badge on center diamond', 'allieNavBadge', ui.allieNavBadge)}</div>`)}
      </div>

      <div data-panel="profile">
        ${card('Profile menu rows', `<p>Reorder, rename or hide any row on the student Profile screen.</p><div id="editor-profile-items">${profileRows}</div>`)}
        ${card('System actions on Profile & Settings', `<p>Control whether students see shortcuts to the Admin Panel, JSON backup export or local profile deletion. Owners can always open <code>/admin</code> directly.</p>
          <div class="check-list">
            ${check('Show Admin Panel link', 'showAdminLink', ui.showAdminLink)}
            ${check('Show Export JSON backup', 'showBackupExport', ui.showBackupExport)}
            ${check('Show Delete Account option', 'showDeleteAccount', ui.showDeleteAccount)}
          </div>`)}
        ${card('Help & Support FAQs', `<p>Questions and answers shown on the student Help &amp; Support screen.</p><div id="editor-faqs">${ui.faqs.map(faqRow).join('')}</div><div style="margin-top:10px">${add('faq', 'Add FAQ')}</div>`)}
        ${card('Timers, Leaves & Refer a Friend', `<div class="field-row-3">
            ${field('Focus preset 1 (min)', 'focus_1', fPresets[0], 3, 'type="number" min="1" max="240" required')}
            ${field('Focus preset 2 (min)', 'focus_2', fPresets[1], 3, 'type="number" min="1" max="240" required')}
            ${field('Focus preset 3 (min)', 'focus_3', fPresets[2], 3, 'type="number" min="1" max="240" required')}
          </div>
          <div class="field-row-3">
            ${field('Break preset 1 (min)', 'break_1', bPresets[0], 3, 'type="number" min="1" max="240" required')}
            ${field('Break preset 2 (min)', 'break_2', bPresets[1], 3, 'type="number" min="1" max="240" required')}
            ${field('Break preset 3 (min)', 'break_3', bPresets[2], 3, 'type="number" min="1" max="240" required')}
          </div>
          ${field('My leaves instructions', 'leaveNote', ui.leaveNote, 240, 'required')}
          ${field('Custom Refer-a-Friend message (optional)', 'referMessage', ui.referMessage, 300, 'placeholder="Leave blank to use default course invite"')}`)}
      </div>

      <div data-panel="blueprint">
        ${card('Tests & Result Analytics Catalog', `<p>Every test shown on Home, Tests tab, Your Tests list, Missed Test screen and Test Result analytics (score, marks summary, swipeable rank cards, Maths/Chemistry/Physics subject cards, low-scoring &amp; remaining topics, sub-topics, syllabus, answer key PDF and leaderboard). Expand any test to edit every number precisely.</p>
          <div class="toolbar" style="margin-bottom:10px;flex-wrap:wrap;gap:8px">
            <span class="chip" id="tests-count-chip">${(ui.testsCatalog || []).length} tests</span>
            <span class="spacer"></span>
            <button type="button" class="btn btn-ghost btn-sm" data-editor="export-tests">Export tests JSON</button>
          </div>
          <div id="editor-tests">${window.TestEditor ? (ui.testsCatalog || []).map(testRow).join('') : '<p class="muted">The test editor could not be loaded. Reload the page.</p>'}</div>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
            ${add('test-item', 'Add blank test')}
            ${add('test-full', 'Add test with full analytics')}
          </div>`)}
        ${card('PYQ Solutions', `<p>Papers on the Tests tab. A paper opens the questions whose Exam &amp; year matches it.</p>${field('Papers, separated by commas', 'pyq_papers', ui.pyqPapers.join(', '), 900)}`)}
        ${card('Personal Mentor (Break Tab)', `<p>Mentor shown under Guidance and Support on the Break tab.</p>
          <div class="field-row">${field('Mentor name', 'wb_name', wb.mentorName, 80, 'required')}${field('Role subtitle', 'wb_role', wb.mentorRole, 60)}</div>
          <div class="field-row">${field('Mentor phone (optional)', 'wb_phone', wb.mentorPhone, 30)}${field('Mentor note', 'wb_note', wb.mentorNote, 260)}</div>`)}
        ${card('Noticeboard Notices (with PDF attachments)', `<p>Rich notices shown on Noticeboard alongside Announcements from the Announcements tab. Add multiple PDF attachments to show the "1 more..." attachment sheet.</p>
          <div id="editor-notices">${(ui.notices || []).map(noticeRow).join('')}</div>
          <div style="margin-top:10px">${add('notice-item', 'Add notice')}</div>`)}
      </div>

      <div data-panel="questions">
        ${card('Question bank', `<p>Questions feed practice, tests, flashcards and review. Enter the exam and year to include a question in PYQ zone.</p>
          <div class="toolbar" style="margin-bottom:12px;flex-wrap:wrap;gap:8px">
            <input class="input" type="search" id="q-filter-text" placeholder="Search questions…" style="max-width:240px" />
            <select class="select" id="q-filter-subject" style="width:auto"><option value="">All subjects</option>${subjectOptions('')}</select>
            <label class="check-option"><input type="checkbox" id="q-filter-pyq"> PYQ only</label>
            <span class="chip" id="q-count-chip">${ui.questions.length} questions</span>
            <span class="spacer"></span>
            <button type="button" class="btn btn-ghost btn-sm" data-editor="export-questions">Export JSON</button>
            <button type="button" class="btn btn-ghost btn-sm" data-editor="import-questions">Import JSON</button>
          </div>
          <div id="q-import-box" class="editor-item" hidden style="margin-bottom:12px">
            <label class="editor-field"><span>Paste questions JSON array (<code>[{"subjectId":"...","prompt":"...","options":["Correct","B","C","D"],"reason":"...","exam":""}]</code>)</span>
              <textarea id="q-import-raw" class="textarea mono" rows="4" placeholder='[{"subjectId":"sub_physics","prompt":"SI unit of force?","options":["Newton","Joule","Watt","Pascal"],"reason":"1 N = 1 kg·m/s²","exam":"JEE Mains 2025"}]'></textarea></label>
            <div class="editor-item-actions">
              <button type="button" class="btn btn-primary btn-sm" data-editor="apply-import-questions">Append questions</button>
              <button type="button" class="btn btn-ghost btn-sm" data-editor="cancel-import-questions">Cancel</button>
            </div>
          </div>
          <div id="editor-bank">${ui.questions.map(question).join('')}</div>
          <div style="margin-top:10px">${add('question', 'Add question')}</div>`)}
      </div>

      <div class="editor-save"><button type="submit" class="btn btn-primary">Save student app</button></div>
    </form>`;

    const form = container.querySelector('form');
    if (window.TestEditor) window.TestEditor.wire();
    const all = (scope, selector) => Array.from(scope.querySelectorAll(selector));
    const value = (scope, name) => scope.querySelector(`[name="${name}"]`)?.value.trim() || '';
    const checked = name => Boolean(form.querySelector(`[name="${name}"]`)?.checked);

    function changePane(key) {
      selected = key;
      all(form, '[data-pane]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pane === key)));
      all(form, '[data-panel]').forEach(s => { s.hidden = s.dataset.panel !== key; });
    }
    changePane(selected);

    function updateTestCount() {
      const chip = form.querySelector('#tests-count-chip');
      if (chip) chip.textContent = `${all(form, '[data-test]').length} tests`;
    }

    function filterQuestions() {
      const q = (form.querySelector('#q-filter-text')?.value || '').trim().toLowerCase();
      const sub = form.querySelector('#q-filter-subject')?.value || '';
      const pyq = Boolean(form.querySelector('#q-filter-pyq')?.checked);
      const items = all(form, '[data-question]');
      let shown = 0;
      for (const el of items) {
        const prompt = value(el, 'prompt').toLowerCase();
        const exam = value(el, 'exam');
        const subj = value(el, 'subject');
        const match = (!q || prompt.includes(q) || exam.toLowerCase().includes(q)) && (!sub || subj === sub) && (!pyq || Boolean(exam));
        el.hidden = !match;
        if (match) shown += 1;
      }
      const chip = form.querySelector('#q-count-chip');
      if (chip) chip.textContent = shown === items.length ? `${items.length} questions` : `${shown} of ${items.length} shown`;
    }

    form.addEventListener('input', e => {
      if (e.target.name === 'prompt') {
        const sum = e.target.closest('details')?.querySelector('.q-sum-text');
        if (sum) sum.textContent = e.target.value.trim() || 'New question';
      }
      if (e.target.name === 'n_title') {
        const sum = e.target.closest('details')?.querySelector('.n-sum');
        if (sum) sum.textContent = e.target.value.trim() || 'New notice';
      }
      if (e.target.id === 'q-filter-text') filterQuestions();
    });
    form.addEventListener('change', e => {
      if (e.target.id === 'q-filter-subject' || e.target.id === 'q-filter-pyq') filterQuestions();
    });

    form.addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.pane) return changePane(btn.dataset.pane);
      const ed = btn.dataset.editor;
      if (!ed) return;
      if (ed === 'up' || ed === 'down') {
        const item = btn.closest('.editor-item');
        if (!item) return;
        const sib = ed === 'up' ? item.previousElementSibling : item.nextElementSibling;
        if (sib) {
          if (ed === 'up') item.parentNode.insertBefore(item, sib);
          else item.parentNode.insertBefore(sib, item);
        }
        return;
      }
      if (ed === 'remove') {
        const item = btn.closest('.editor-item');
        if (item.hasAttribute('data-course') && all(form, '[data-course]').length === 1) return toast('Keep at least one course.', 'error');
        item.remove();
        if (item.hasAttribute('data-question')) filterQuestions();
        if (item.hasAttribute('data-test')) updateTestCount();
        return;
      }
      if (ed === 'remove-nfile') {
        btn.closest('[data-nfile]')?.remove();
        return;
      }
      if (ed === 'add-nfile') {
        const list = btn.closest('[data-notice]').querySelector('[data-notice-files]');
        if (list.children.length >= 6) return toast('Up to 6 attachments per notice.', 'error');
        list.insertAdjacentHTML('beforeend', noticeFileRow({ name: '', url: '' }));
        list.lastElementChild.querySelector('input')?.focus();
        return;
      }
      if (ed === 'dup-course') {
        const src = btn.closest('[data-course]');
        const parent = form.querySelector('#editor-courses');
        if (parent.children.length >= 30) return toast('Up to 30 courses are supported.', 'error');
        const copy = { grade: value(src, 'grade'), exam: value(src, 'exam') + ' Copy', mode: value(src, 'mode'), subjects: all(src, 'input[name="subjects"]:checked').map(x => x.value) };
        src.insertAdjacentHTML('afterend', course(copy));
        return;
      }
      if (ed === 'dup-test' && window.TestEditor) {
        const src = btn.closest('[data-test]');
        const parent = form.querySelector('#editor-tests');
        if (parent.children.length >= 40) return toast('Up to 40 tests are supported.', 'error');
        const old = (ui.testsCatalog || []).find(x => x.id === src.dataset.test) || {};
        const snap = window.TestEditor.read(src, old);
        snap.id = 'test_' + id().slice(0, 8);
        snap.title = `${snap.title} (Copy)`;
        src.insertAdjacentHTML('afterend', testRow(snap));
        src.nextElementSibling.open = true;
        updateTestCount();
        toast('Test duplicated — edit fields and click Save student app');
        return;
      }
      if (ed === 'dup-notice') {
        const src = btn.closest('[data-notice]');
        const parent = form.querySelector('#editor-notices');
        if (parent.children.length >= 60) return toast('Up to 60 notices are supported.', 'error');
        const copy = {
          id: 'nt_' + id().slice(0, 8),
          category: value(src, 'n_cat'),
          dateLabel: value(src, 'n_date'),
          important: src.querySelector('[name=n_imp]').checked,
          title: value(src, 'n_title') + ' (Copy)',
          body: value(src, 'n_body'),
          attachments: all(src, '[data-nfile]').map(f => ({ name: value(f, 'nf_name'), url: value(f, 'nf_url') })).filter(a => a.name),
        };
        src.insertAdjacentHTML('afterend', noticeRow(copy));
        src.nextElementSibling.open = true;
        return;
      }
      if (ed === 'course') {
        const parent = form.querySelector('#editor-courses');
        if (parent.children.length >= 30) return toast('Up to 30 courses are supported.', 'error');
        parent.insertAdjacentHTML('beforeend', course({ grade: '', exam: '', mode: 'Classroom', subjects: [] }));
        parent.lastElementChild.querySelector('input').focus();
        return;
      }
      if (ed === 'faq') {
        const parent = form.querySelector('#editor-faqs');
        if (parent.children.length >= 30) return toast('Up to 30 FAQs are supported.', 'error');
        parent.insertAdjacentHTML('beforeend', faqRow({ q: '', a: '' }));
        parent.lastElementChild.querySelector('input').focus();
        return;
      }
      if (ed === 'batch') {
        const parent = form.querySelector('#editor-batches');
        if (parent.children.length >= 12) return toast('Up to 12 batches are supported.', 'error');
        parent.insertAdjacentHTML('beforeend', batchRow({ program: '', tag: 'Regular', timing: 'Morning', batchName: '', validTill: '', formId: '' }));
        parent.lastElementChild.querySelector('input').focus();
        return;
      }
      if (ed === 'ongoing') {
        const parent = form.querySelector('#editor-ongoing');
        if (parent.children.length >= 12) return toast('Up to 12 ongoing topics are supported.', 'error');
        parent.insertAdjacentHTML('beforeend', ongoingRow({ title: '', subjectId: data.subjects[0]?.id || '', subject: data.subjects[0]?.name || '' }));
        parent.lastElementChild.querySelector('input').focus();
        return;
      }
      if (ed === 'test-item' || ed === 'test-full') {
        const parent = form.querySelector('#editor-tests');
        if (parent.children.length >= 40) return toast('Up to 40 tests are supported.', 'error');
        const newTestId = 'test_' + id().slice(0, 8);
        const model = ed === 'test-full' && window.TestEditor?.fullTemplate
          ? window.TestEditor.fullTemplate(newTestId)
          : { id: newTestId, title: 'MINOR TEST', dateLabel: '10 Jan', fullDate: '10th Jan, 2027', durationMin: 180, mode: 'Offline', paperType: 'Main Test', status: 'upcoming', resultsOut: false, syllabus: '', score: 0, maxScore: 300, classAvg: 0, accuracy: 0, summary: { correct: 0, correctMarks: 0, incorrect: 0, incorrectMarks: 0, unattempted: 75 }, ranks: [], subjects: [], leaderboard: [] };
        parent.insertAdjacentHTML('beforeend', testRow(model));
        parent.lastElementChild.open = true;
        parent.lastElementChild.querySelector('input')?.focus();
        updateTestCount();
        return;
      }
      if (ed === 'export-tests' && window.TestEditor) {
        const ts = all(form, '[data-test]').map(t => window.TestEditor.read(t, (ui.testsCatalog || []).find(x => x.id === t.dataset.test) || {}));
        const blob = new Blob([JSON.stringify(ts, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'allen-tests.json'; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        toast(`Exported ${ts.length} tests`);
        return;
      }
      if (ed === 'notice-item') {
        const parent = form.querySelector('#editor-notices');
        if (parent.children.length >= 60) return toast('Up to 60 notices are supported.', 'error');
        parent.insertAdjacentHTML('beforeend', noticeRow({ id: 'nt_' + id().slice(0, 8), category: 'Announcements', important: true, dateLabel: 'Today', title: '', body: '', attachments: [] }));
        parent.lastElementChild.querySelector('[name=n_title]').focus();
        return;
      }
      if (ed === 'dup-question') {
        const src = btn.closest('[data-question]');
        const parent = form.querySelector('#editor-bank');
        if (parent.children.length >= 500) return toast('This question bank has 500 questions.', 'error');
        const copy = {
          id: id(),
          subjectId: value(src, 'subject'),
          prompt: value(src, 'prompt'),
          exam: value(src, 'exam'),
          reason: value(src, 'reason'),
          options: ['answer', 'option1', 'option2', 'option3'].map(n => value(src, n)),
        };
        src.insertAdjacentHTML('afterend', question(copy));
        src.nextElementSibling.open = true;
        filterQuestions();
        return;
      }
      if (ed === 'question') {
        if (!data.subjects.length) return toast('Add a subject first.', 'error');
        const parent = form.querySelector('#editor-bank');
        if (parent.children.length >= 500) return toast('This question bank has 500 questions.', 'error');
        parent.insertAdjacentHTML('beforeend', question({ id: id(), subjectId: data.subjects[0].id, options: [] }));
        parent.lastElementChild.hidden = false;
        parent.lastElementChild.querySelector('[name=prompt]').focus();
        filterQuestions();
        return;
      }
      if (ed === 'export-questions') {
        const qs = collectQuestions();
        const blob = new Blob([JSON.stringify(qs, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'allen-questions.json'; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        toast(`Exported ${qs.length} questions`);
        return;
      }
      if (ed === 'import-questions') {
        const box = form.querySelector('#q-import-box');
        box.hidden = !box.hidden;
        return;
      }
      if (ed === 'cancel-import-questions') {
        form.querySelector('#q-import-box').hidden = true;
        return;
      }
      if (ed === 'apply-import-questions') {
        if (!data.subjects.length) return toast('Add a subject first.', 'error');
        let list;
        try { list = JSON.parse(form.querySelector('#q-import-raw').value); }
        catch { return toast('Invalid JSON. Paste an array of question objects.', 'error'); }
        if (!Array.isArray(list) || !list.length) return toast('Paste a non-empty JSON array of questions.', 'error');
        const parent = form.querySelector('#editor-bank');
        const validSubjects = new Set(data.subjects.map(s => s.id));
        let added = 0;
        for (const raw of list) {
          if (parent.children.length >= 500) break;
          if (!raw || !raw.prompt || !Array.isArray(raw.options) || raw.options.length < 2) continue;
          const sid = validSubjects.has(raw.subjectId) ? raw.subjectId : data.subjects[0].id;
          parent.insertAdjacentHTML('beforeend', question({
            id: id(),
            subjectId: sid,
            prompt: String(raw.prompt).slice(0, 600),
            exam: String(raw.exam || '').slice(0, 64),
            reason: String(raw.reason || '').slice(0, 600),
            options: raw.options.slice(0, 4).map(v => String(v || '').slice(0, 240)),
          }));
          added += 1;
        }
        if (!added) return toast('No valid questions found in JSON.', 'error');
        form.querySelector('#q-import-raw').value = '';
        form.querySelector('#q-import-box').hidden = true;
        filterQuestions();
        toast(`Added ${added} question${added === 1 ? '' : 's'} — click Save student app to persist`);
      }
    });

    function collectQuestions() {
      return all(form, '[data-question]').map(q => ({
        id: q.dataset.question,
        subjectId: value(q, 'subject'),
        prompt: value(q, 'prompt'),
        exam: value(q, 'exam'),
        reason: value(q, 'reason'),
        options: ['answer', 'option1', 'option2', 'option3'].map(n => value(q, n)).filter(Boolean),
      }));
    }

    form.onsubmit = async e => {
      e.preventDefault();
      const fields = all(form, 'input,select,textarea').filter(f => !f.closest('#q-import-box') && !f.id?.startsWith('q-filter-'));
      const invalid = fields.find(f => !f.checkValidity() || (f.required && !f.value.trim()));
      if (invalid) {
        changePane(invalid.closest('[data-panel]').dataset.panel);
        const hiddenItem = invalid.closest('[data-question]');
        if (hiddenItem && hiddenItem.hidden) {
          form.querySelector('#q-filter-text').value = '';
          form.querySelector('#q-filter-subject').value = '';
          form.querySelector('#q-filter-pyq').checked = false;
          filterQuestions();
        }
        let p = invalid.parentElement;
        while (p && p !== form) { if (p.tagName === 'DETAILS') p.open = true; p = p.parentElement; }
        invalid.focus(); invalid.reportValidity(); toast('Check the highlighted field.', 'error'); return;
      }
      const config = {};
      for (const key of ['name', 'phone', 'email', 'enrolledBadge', 'appVersion', 'order', 'supportEmail', 'focusUrl', 'goal', 'slogan', 'cta',
        'whatsNewLabel', 'quickTitle', 'heroKicker', 'scheduleTitle', 'subjectsTitle', 'allieNavBadgeText', 'centerTarget', 'leaveNote', 'referMessage']) {
        config[key] = value(form, key);
      }
      for (const key of ['showWhatsNew', 'showHero', 'showSchedule', 'showTestsWidget', 'showHowToUse', 'showPromoBanners', 'showHomeLibrary', 'allieNavBadge', 'showAdminLink', 'showBackupExport', 'showDeleteAccount']) {
        config[key] = checked(key);
      }
      if (config.focusUrl && !/^https:\/\//i.test(config.focusUrl)) return toast('Use an HTTPS address for ALLEN Focus.', 'error');
      config.navLabels = {
        home: value(form, 'nav_home'),
        planner: value(form, 'nav_planner'),
        tests: value(form, 'nav_tests'),
        break: value(form, 'nav_break'),
      };
      config.focusPresets = ['focus_1', 'focus_2', 'focus_3'].map(n => Number(value(form, n)));
      config.breakPresets = ['break_1', 'break_2', 'break_3'].map(n => Number(value(form, n)));
      config.referral = { headline: value(form, 'ref_head'), ribbon: value(form, 'ref_ribbon'), youWin: value(form, 'ref_you'), theyWin: value(form, 'ref_they') };
      const tabFeats = value(form, 'tab_features').split(',').map(s => s.trim()).filter(Boolean);
      config.tabletPromo = { ...tab, title: value(form, 'tab_title'), subtitle: value(form, 'tab_sub'), features: tabFeats.length ? tabFeats : tab.features, cta: value(form, 'tab_cta'), url: value(form, 'tab_url') };
      config.howToUse = all(form, '[data-htu]').map(h => {
        const old = (ui.howToUse || []).find(x => x.id === h.dataset.htu) || {};
        return {
          ...old,
          id: h.dataset.htu,
          title: value(h, 'htu_title'),
          target: value(h, 'htu_target'),
          color: value(h, 'htu_color') || old.color,
          summary: value(h, 'htu_summary'),
          tip: value(h, 'htu_tip'),
        };
      });
      config.personalDetails = {
        gender: value(form, 'pd_gender'), bloodGroup: value(form, 'pd_blood'), dob: value(form, 'pd_dob'),
        parentName: value(form, 'pd_pname'), parentPhone: value(form, 'pd_pphone'),
        batches: all(form, '[data-batch]').map(b => ({ program: value(b, 'b_program'), tag: value(b, 'b_tag'), timing: value(b, 'b_timing'), batchName: value(b, 'b_name'), validTill: value(b, 'b_valid'), formId: value(b, 'b_form') })),
      };
      config.wellbeing = { mentorName: value(form, 'wb_name'), mentorRole: value(form, 'wb_role'), mentorPhone: value(form, 'wb_phone'), mentorNote: value(form, 'wb_note') };
      config.ongoingTopics = all(form, '[data-ongoing]').map(o => {
        const sid = value(o, 'o_subject');
        const sObj = data.subjects.find(s => s.id === sid);
        return { title: value(o, 'o_title'), subjectId: sid, subject: sObj?.name || '' };
      });
      config.completedChapters = ui.completedChapters;
      config.pyqPapers = value(form, 'pyq_papers').split(',').map(v => v.trim()).filter(Boolean);
      config.testsCatalog = window.TestEditor ? all(form, '[data-test]').map(t => {
        const old = (ui.testsCatalog || []).find(x => x.id === t.dataset.test) || {};
        const next = window.TestEditor.read(t, old);
        t.querySelector('.t-sum').textContent = `${next.title} · ${next.dateLabel}`;
        return next;
      }) : ui.testsCatalog;
      config.notices = all(form, '[data-notice]').map(n => ({
        id: n.dataset.notice,
        category: value(n, 'n_cat'),
        dateLabel: value(n, 'n_date'),
        important: n.querySelector('[name=n_imp]').checked,
        title: value(n, 'n_title'),
        body: value(n, 'n_body'),
        attachments: all(n, '[data-nfile]').map(f => ({ name: value(f, 'nf_name'), url: value(f, 'nf_url') })).filter(a => a.name),
      }));
      config.courses = all(form, '[data-course]').map(c => ({
        grade: value(c, 'grade'), exam: value(c, 'exam'), mode: value(c, 'mode'),
        subjects: all(c, 'input[name="subjects"]:checked').map(x => x.value),
      }));
      config.tools = all(form, '[data-tool]').map(t => ({
        id: t.dataset.tool, title: value(t, 'title'),
        visible: t.querySelector('[name=visible]').checked,
        badge: t.querySelector('[name=badge]').checked,
      }));
      config.profileItems = all(form, '[data-profile-item]').map(p => ({
        id: p.dataset.profileItem,
        label: value(p, 'plabel'),
        visible: p.querySelector('[name=pvisible]').checked,
      }));
      config.faqs = all(form, '[data-faq]').map(f => ({ q: value(f, 'faq_q'), a: value(f, 'faq_a') }));
      config.questions = collectQuestions();

      const button = form.querySelector('[type=submit]');
      button.disabled = true;
      try { await save(config); toast('Student app saved'); }
      catch (err) { toast(err.message, 'error'); }
      finally { button.disabled = false; }
    };
  };
})();
