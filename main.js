import { createClient } from '@supabase/supabase-js';

const root = document.querySelector('#root');
const toastRoot = document.querySelector('#toast-root');
const CONFIG_KEY = 'studyx.public.supabase.config.v1';
const PREFS_KEY = 'studyx.preferences.v1';

let supabase = null;
let currentUser = null;
let currentProfile = null;
let currentPage = 'dashboard';
let activeConversation = null;
let activeAudio = null;
let activeRealtimeChannel = null;
let activeQuiz = null;
let timerSeconds = 25 * 60;
let timerStartedAt = null;
let timerInterval = null;
let authListenerRegistered = false;
let currentTheme = localStorage.getItem('studyx.theme') || 'dark';
let pageCache = {};
let renderVersion = 0;

const NAV = [
  { section: 'Overview', items: [
    ['dashboard', '▦', 'Dashboard'], ['profile', '◉', 'My profile'], ['notifications', '◌', 'Notifications']
  ]},
  { section: 'Study', items: [
    ['subjects', '▤', 'Subjects'], ['notes', '▧', 'Study notes'], ['files', '⇧', 'My files'], ['tasks', '☑', 'Tasks & planner'], ['pomodoro', '◷', 'Focus timer'], ['flashcards', '▱', 'Flashcards'], ['quizzes', '✓', 'Quizzes']
  ]},
  { section: 'Learn', items: [
    ['ai', '✦', 'AI study tutor'], ['videos', '▷', 'Learning videos'], ['music', '♫', 'Study music']
  ]},
  { section: 'Community', items: [
    ['friends', '♡', 'Friends'], ['groups', '◎', 'Study groups'], ['rooms', '▣', 'Study rooms'], ['messages', '▤', 'Messages']
  ]},
  { section: 'Account', items: [
    ['reports', '⌁', 'My reports'], ['admin', '♙', 'Admin center'], ['settings', '⚙', 'Settings']
  ]}
];

const esc = (v = '') => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate = v => v ? new Date(v).toLocaleString() : '—';
const initials = name => (name || 'S').trim().split(/\s+/).slice(0,2).map(x => x[0]?.toUpperCase() || '').join('') || 'S';
const cfg = () => { try { const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null'); if (saved?.url && saved?.anonKey) return saved; } catch {} const url = import.meta.env.VITE_SUPABASE_URL || ''; const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || ''; return url && anonKey ? { url, anonKey } : null; };
const prefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { return {}; } };
const uid = () => currentUser?.id;
const friendlyError = e => e?.message || e?.error_description || 'Something went wrong. Please try again.';

function toast(message, kind='info') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  toastRoot.append(el);
  setTimeout(() => el.remove(), 4200);
}

function setTheme(theme) {
  currentTheme = theme;
  localStorage.setItem('studyx.theme', theme);
  document.documentElement.dataset.theme = theme;
}

function initClient(configuration) {
  if (!configuration?.url || !configuration?.anonKey) throw new Error('Add your Supabase Project URL and anon/public key first.');
  const url = configuration.url.trim().replace(/\/$/, '');
  if (!/^https:\/\/[a-zA-Z0-9-]+\.supabase\.co$/.test(url)) throw new Error('The Project URL should look like https://your-project-ref.supabase.co');
  supabase = createClient(url, configuration.anonKey.trim(), {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  return supabase;
}

function shellSetup() {
  root.innerHTML = `
    <div class="setup-wrap">
      <div class="setup-card glass-card">
        <div class="brand-lockup"><div class="brand-mark">S</div><div><div class="brand-name">StudyX</div><div class="brand-tag">YOUR PERSONAL LEARNING SPACE</div></div></div>
        <span class="eyebrow">ONE-TIME CONNECTION</span>
        <h1>Connect your StudyX database</h1>
        <p class="muted">Connect the Supabase project that already contains your StudyX tables. This website will use that project; it will not create a new database.</p>
        <form id="connect-form" class="form-stack">
          <label>Supabase Project URL<input name="url" type="url" required placeholder="https://your-project-ref.supabase.co" autocomplete="url"></label>
          <label>Supabase anon / publishable key<textarea name="anonKey" rows="3" required placeholder="Paste your public anon or publishable key"></textarea></label>
          <button class="btn primary full" type="submit">Connect existing Supabase <span>→</span></button>
        </form>
        <div class="security-note"><span>▣</span><p>Use only the <b>anon / publishable key</b>. Never paste a service_role key, database password or Google client secret here. The public key is protected by your database RLS policies.</p></div>
        <details class="help-details"><summary>Where do I find these values?</summary><ol><li>Open your existing project in Supabase.</li><li>Go to <b>Project Settings → API</b> (or API Keys).</li><li>Copy the Project URL.</li><li>Copy the <b>anon public</b> or <b>publishable</b> key. Do not copy the service_role or secret key.</li></ol></details>
      </div>
    </div>`;
  document.querySelector('#connect-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const configuration = { url: fd.get('url').trim(), anonKey: fd.get('anonKey').trim() };
    const btn = e.currentTarget.querySelector('button');
    btn.disabled = true; btn.textContent = 'Checking connection…';
    try {
      const client = initClient(configuration);
      const { error } = await client.auth.getSession();
      if (error) throw error;
      localStorage.setItem(CONFIG_KEY, JSON.stringify(configuration));
      toast('Supabase connection settings saved in this browser.', 'success');
      await boot();
    } catch (err) {
      btn.disabled = false; btn.innerHTML = 'Connect existing Supabase <span>→</span>';
      toast(friendlyError(err), 'error');
    }
  });
}

function authScreen(message='') {
  root.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-aside">
        <div class="brand-lockup"><div class="brand-mark">S</div><div><div class="brand-name">StudyX</div><div class="brand-tag">LEARN TOGETHER. GROW FURTHER.</div></div></div>
        <div class="auth-pitch"><span class="eyebrow">YOUR LEARNING SPACE</span><h1>Make every<br><em>study session</em><br>count.</h1><p>Notes, focus tools, quizzes and a community built around your learning goals.</p><div class="feature-chips"><span>✦ AI learning</span><span>◷ Focus tools</span><span>♡ Study community</span></div></div>
        <div class="auth-footer">StudyX · A calmer way to learn</div>
      </div>
      <div class="auth-main"><div class="auth-box">
        <span class="eyebrow">WELCOME TO STUDYX</span><h2>Sign in to your account</h2><p class="muted">Use your own account. No demo accounts are created.</p>
        ${message ? `<div class="inline-message">${esc(message)}</div>` : ''}
        <form id="signin-form" class="form-stack"><label>Email address<input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label><label>Password<input name="password" type="password" required autocomplete="current-password" placeholder="Your password"></label><button class="btn primary full" type="submit">Sign in <span>→</span></button></form>
        <div class="or"><span></span>or<span></span></div>
        <button class="btn google full" id="google-login"><span class="google-g">G</span> Continue with Google</button>
        <div class="auth-links"><button class="text-button" id="show-signup">Create an account</button><button class="text-button" id="forgot-password">Forgot password?</button></div>
        <p class="tiny muted center">By continuing, you agree to use StudyX responsibly.</p>
      </div></div>
    </div>`;
  document.querySelector('#signin-form').addEventListener('submit', async e => {
    e.preventDefault(); const fd = new FormData(e.currentTarget); const btn = e.currentTarget.querySelector('button');
    btn.disabled = true; btn.textContent = 'Signing in…';
    const { error } = await supabase.auth.signInWithPassword({ email: fd.get('email'), password: fd.get('password') });
    if (error) { toast(friendlyError(error), 'error'); btn.disabled=false; btn.innerHTML='Sign in <span>→</span>'; }
  });
  document.querySelector('#google-login').addEventListener('click', async () => {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
    if (error) toast(friendlyError(error), 'error');
  });
  document.querySelector('#show-signup').addEventListener('click', showSignup);
  document.querySelector('#forgot-password').addEventListener('click', showForgotPassword);
}

function showSignup() {
  const box = document.querySelector('.auth-box');
  box.innerHTML = `<span class="eyebrow">JOIN STUDYX</span><h2>Create your account</h2><p class="muted">Your own private learning space starts here.</p>
    <form id="signup-form" class="form-stack"><label>Full name<input name="name" required autocomplete="name" placeholder="Your name"></label><label>Email address<input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label><label>Password<input name="password" type="password" minlength="8" required autocomplete="new-password" placeholder="At least 8 characters"></label><button class="btn primary full" type="submit">Create account <span>→</span></button></form>
    <div class="auth-links"><button class="text-button" id="back-signin">Back to sign in</button></div>`;
  document.querySelector('#signup-form').addEventListener('submit', async e => {
    e.preventDefault(); const fd=new FormData(e.currentTarget); const btn=e.currentTarget.querySelector('button'); btn.disabled=true; btn.textContent='Creating account…';
    const { data, error } = await supabase.auth.signUp({ email:fd.get('email'), password:fd.get('password'), options:{ data:{ full_name:fd.get('name') } } });
    if(error){ toast(friendlyError(error),'error'); btn.disabled=false; btn.innerHTML='Create account <span>→</span>'; return; }
    if(data.session){ await ensureProfile(data.user, fd.get('name')); }
    else toast('Account created. Check your email to confirm your address, then sign in.','success');
  });
  document.querySelector('#back-signin').addEventListener('click',()=>authScreen());
}

function showForgotPassword() {
  const box=document.querySelector('.auth-box');
  box.innerHTML=`<span class="eyebrow">ACCOUNT RECOVERY</span><h2>Reset your password</h2><p class="muted">We will send a password reset link to your email.</p><form id="reset-form" class="form-stack"><label>Email address<input name="email" type="email" required placeholder="you@example.com"></label><button class="btn primary full" type="submit">Send reset link</button></form><div class="auth-links"><button class="text-button" id="back-signin">Back to sign in</button></div>`;
  document.querySelector('#reset-form').addEventListener('submit',async e=>{e.preventDefault();const email=new FormData(e.currentTarget).get('email');const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin});if(error)toast(friendlyError(error),'error');else toast('Password reset email sent. Check your inbox.','success');});
  document.querySelector('#back-signin').addEventListener('click',()=>authScreen());
}

async function ensureProfile(user, name='') {
  const fullName = name || user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Student';
  const { data: existing } = await supabase.from('profiles').select('id').eq('id',user.id).maybeSingle();
  if (!existing) {
    const { error } = await supabase.from('profiles').insert({ id:user.id, email:user.email, full_name:fullName, display_name:fullName });
    if (error && !/duplicate|already exists/i.test(error.message)) console.warn('Profile creation:', error.message);
  }
  await loadProfile();
}

async function loadProfile() {
  const { data, error } = await supabase.from('profiles').select('*').eq('id',uid()).maybeSingle();
  if (error) console.warn('Profile read:', error.message);
  currentProfile = data || { id:uid(), email:currentUser?.email, full_name:currentUser?.user_metadata?.full_name || currentUser?.email?.split('@')[0] || 'Student' };
}

function navMarkup() {
  return NAV.map(group => `<div class="nav-group"><div class="nav-label">${group.section}</div>${group.items.map(([id,icon,label])=>`<button class="nav-item ${currentPage===id?'active':''}" data-page="${id}"><span class="nav-icon">${icon}</span><span>${label}</span>${id==='notifications'?'<span class="nav-dot"></span>':''}</button>`).join('')}</div>`).join('');
}

function appShell() {
  const display = currentProfile?.display_name || currentProfile?.full_name || currentUser.email;
  root.innerHTML = `<div class="app-shell">
    <aside class="sidebar" id="sidebar"><div class="sidebar-brand"><div class="brand-mark">S</div><div><div class="brand-name">StudyX</div><div class="brand-tag">LEARN · FOCUS · GROW</div></div><button class="icon-button mobile-close" id="close-sidebar">×</button></div>
      <nav class="side-nav">${navMarkup()}</nav>
      <div class="sidebar-bottom"><div class="mini-profile"><div class="avatar">${esc(initials(display))}</div><div class="mini-profile-text"><b>${esc(display)}</b><small>${esc(currentUser.email)}</small></div><button class="icon-button" id="signout" title="Sign out">⇥</button></div><div class="side-caption">STUDYX · YOUR SPACE TO GROW</div></div>
    </aside>
    <div class="main-column"><header class="topbar"><button class="icon-button menu-toggle" id="open-sidebar">☰</button><div class="breadcrumb"><span>StudyX</span><span class="crumb-sep">/</span><b id="page-title">Dashboard</b></div><div class="topbar-actions"><span class="connection-pill"><i></i> Connected</span><button class="icon-button" id="theme-toggle" title="Toggle theme">◐</button><button class="avatar top-avatar" data-page="profile">${esc(initials(display))}</button></div></header><main class="page-content" id="page-content"><div class="page-loading"><div class="spinner"></div><span>Loading your workspace…</span></div></main></div>
  </div>`;
  document.querySelectorAll('[data-page]').forEach(el=>el.addEventListener('click',()=>navigate(el.dataset.page)));
  document.querySelector('#signout').addEventListener('click',async()=>{const {error}=await supabase.auth.signOut();if(error)toast(friendlyError(error),'error');});
  document.querySelector('#theme-toggle').addEventListener('click',()=>{setTheme(currentTheme==='dark'?'light':'dark');});
  document.querySelector('#open-sidebar').addEventListener('click',()=>document.querySelector('#sidebar').classList.add('open'));
  document.querySelector('#close-sidebar').addEventListener('click',()=>document.querySelector('#sidebar').classList.remove('open'));
  renderPage();
}

function navigate(page) {
  currentPage=page; activeConversation=null; activeQuiz=null; pageCache={};
  if(activeRealtimeChannel && supabase){supabase.removeChannel(activeRealtimeChannel);activeRealtimeChannel=null;}
  document.querySelectorAll('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.page===page));
  document.querySelector('#sidebar')?.classList.remove('open');
  renderPage();
}

function pageHeader(title, subtitle, action='') {
  document.querySelector('#page-title').textContent=title;
  return `<div class="page-heading"><div><span class="eyebrow">YOUR STUDYX</span><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
}
function emptyState(icon,title,copy){return `<div class="empty-state"><div class="empty-icon">${icon}</div><h3>${title}</h3><p>${copy}</p></div>`;}
function card(title,body,extra=''){return `<section class="panel"><div class="panel-head"><h3>${title}</h3>${extra}</div>${body}</section>`;}
function stat(label,value,icon,sub='From your account'){return `<div class="stat-card"><div class="stat-top"><span>${label}</span><i>${icon}</i></div><strong>${value}</strong><small>${sub}</small></div>`;}
function listRows(rows, renderRow, emptyTitle='Nothing here yet', emptyCopy='Your real data will appear here when you add it.') {return rows?.length?`<div class="row-list">${rows.map(renderRow).join('')}</div>`:emptyState('＋',emptyTitle,emptyCopy);}
function row(title,sub,meta='',actions=''){return `<div class="data-row"><div class="data-row-main"><b>${esc(title)}</b><small>${esc(sub||'')}</small></div><div class="data-row-meta">${meta}</div>${actions}</div>`;}
function btn(label,attrs='',cls='btn small secondary'){return `<button class="${cls}" ${attrs}>${label}</button>`;}
function modal(title,content){return `<div class="modal-backdrop" id="modal"><div class="modal"><div class="modal-head"><h3>${title}</h3><button class="icon-button" id="modal-close">×</button></div>${content}</div></div>`;}
function showModal(title,content,after){document.body.insertAdjacentHTML('beforeend',modal(title,content));document.querySelector('#modal-close').addEventListener('click',closeModal);document.querySelector('#modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal();});after?.();}
function closeModal(){document.querySelector('#modal')?.remove();}
function formField(label,name,placeholder='',type='text',required=true){return `<label>${label}<input name="${name}" type="${type}" ${required?'required':''} placeholder="${esc(placeholder)}"></label>`;}
function formArea(label,name,placeholder=''){return `<label>${label}<textarea name="${name}" rows="4" placeholder="${esc(placeholder)}"></textarea></label>`;}
function formSelect(label,name,options){return `<label>${label}<select name="${name}">${options.map(([v,l])=>`<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select></label>`;}

async function renderPage() {
  const target=document.querySelector('#page-content'); if(!target)return;
  const thisRender=++renderVersion;
  target.innerHTML='<div class="page-loading"><div class="spinner"></div><span>Loading your workspace…</span></div>';
  try {
    const pages={dashboard:pageDashboard,profile:pageProfile,notifications:pageNotifications,subjects:pageSubjects,notes:pageNotes,files:pageFiles,tasks:pageTasks,pomodoro:pagePomodoro,flashcards:pageFlashcards,quizzes:pageQuizzes,ai:pageAI,videos:pageVideos,music:pageMusic,friends:pageFriends,groups:pageGroups,rooms:pageRooms,messages:pageMessages,reports:pageReports,admin:pageAdmin,settings:pageSettings};
    const renderer=pages[currentPage]||pageDashboard;
    const html=await renderer();
    if(thisRender!==renderVersion)return;
    target.innerHTML=html;
    bindPageEvents();
  } catch(error) {
    if(thisRender!==renderVersion)return;
    target.innerHTML=`<div class="error-panel"><b>Could not load this section</b><p>${esc(friendlyError(error))}</p><button class="btn secondary" id="retry-page">Try again</button></div>`;
    document.querySelector('#retry-page')?.addEventListener('click',renderPage);
  }
}

async function safeRows(table, queryFn) {
  let q=supabase.from(table).select('*');
  if(queryFn) q=queryFn(q);
  const {data,error}=await q;
  if(error) throw error;
  return data||[];
}

async function pageDashboard(){
  const [tasks,notes,sessions,subjects,notifs]=await Promise.all([
    safeRows('tasks',q=>q.eq('user_id',uid()).order('created_at',{ascending:false}).limit(8)),
    safeRows('study_notes',q=>q.eq('user_id',uid()).order('updated_at',{ascending:false}).limit(5)),
    safeRows('study_sessions',q=>q.eq('user_id',uid()).order('started_at',{ascending:false}).limit(30)),
    safeRows('subjects',q=>q.eq('user_id',uid())),
    safeRows('notifications',q=>q.eq('user_id',uid()).is('read_at',null).limit(10))
  ]);
  const done=tasks.filter(t=>String(t.status||'').toLowerCase()==='completed').length;
  const minutes=sessions.reduce((n,s)=>n+(Number(s.duration_seconds)||0),0)/60;
  const name=currentProfile?.display_name||currentProfile?.full_name||'Student';
  return `${pageHeader('Your dashboard','A clear view of your learning, one step at a time.',`<button class="btn primary" data-page="tasks">＋ New task</button>`)}
    <div class="welcome-banner"><div><span class="eyebrow">WELCOME TO YOUR SPACE</span><h2>Good to see you, ${esc(name.split(' ')[0])}.</h2><p>Your learning space is ready. Start with one small win today.</p></div><div class="banner-orbit">S</div></div>
    <div class="stats-grid">${stat('Subjects',subjects.length,'▤')}${stat('Study notes',notes.length,'▧')}${stat('Tasks completed',done,'✓')}${stat('Focus time',`${Math.floor(minutes/60)}h ${Math.round(minutes%60)}m`,'◷')}</div>
    <div class="content-grid two-col">${card('Your tasks',listRows(tasks.slice(0,5),t=>row(t.title,t.description,t.status||'pending',`<button class="text-button" data-complete-task="${t.id}">Complete</button>`),'No tasks yet','Add your first task to start planning.'))}${card('Recent notes',listRows(notes,n=>row(n.title,n.content?.slice(0,72)||'No preview',fmtDate(n.updated_at)),'No notes yet','Your study notes will appear here.'))}</div>
    ${card('Notifications',notifs.length?listRows(notifs,n=>row(n.title,n.body,fmtDate(n.created_at))):emptyState('◌','You are all caught up','New notifications will appear here.'))}`;
}

async function pageProfile(){
  const p=currentProfile||{};
  return `${pageHeader('My profile','Manage the details shown on your StudyX account.')}${card('Profile details',`<form id="profile-form" class="form-grid">${formField('Display name','display_name','Your display name')}${formField('Username','username','Choose a username')}${formField('Email','email',currentUser.email,'email',false)}${formField('Avatar image URL','avatar_url','https://…', 'url',false)}${formArea('Bio','bio','A little about your learning goals')}${formSelect('Profile visibility','is_profile_public',[['false','Private'],['true','Public']])}<div class="form-actions"><button class="btn primary" type="submit">Save profile</button></div></form>`)}`;
}

async function pageSubjects(){
 const rows=await safeRows('subjects',q=>q.eq('user_id',uid()).order('created_at',{ascending:false}));
 return `${pageHeader('Subjects','Organize your learning by subject.',`<button class="btn primary" id="add-subject">＋ Add subject</button>`)}${card('Your subjects',listRows(rows,s=>row(s.name,`Color: ${s.color||'default'}`,fmtDate(s.created_at),`<button class="text-button danger" data-delete-subject="${s.id}">Delete</button>`),'No subjects yet','Add a subject such as Biology, Mathematics or English.'))}`;
}

async function pageNotes(){
 const rows=await safeRows('study_notes',q=>q.eq('user_id',uid()).order('updated_at',{ascending:false}));
 return `${pageHeader('Study notes','Write, organize and revisit your learning notes.',`<button class="btn primary" id="add-note">＋ New note</button>`)}${card('Your notes',listRows(rows,n=>row(n.title,n.content?.slice(0,120),fmtDate(n.updated_at),`<button class="text-button" data-edit-note="${n.id}">Edit</button> <button class="text-button danger" data-delete-note="${n.id}">Delete</button>`),'No notes yet','Your saved notes will appear here.'))}`;
}

async function pageTasks(){
 const rows=await safeRows('tasks',q=>q.eq('user_id',uid()).order('due_at',{ascending:true,nullsFirst:false}));
 return `${pageHeader('Tasks & planner','Turn your plans into manageable steps.',`<button class="btn primary" id="add-task">＋ Add task</button>`)}${card('Your tasks',listRows(rows,t=>row(t.title,t.description,`${esc(t.status||'pending')} · ${fmtDate(t.due_at)}`,`<button class="text-button" data-toggle-task="${t.id}" data-status="${esc(t.status||'pending')}">${String(t.status).toLowerCase()==='completed'?'Reopen':'Complete'}</button> <button class="text-button danger" data-delete-task="${t.id}">Delete</button>`),'No tasks yet','Add a task and set a due date to plan your study time.'))}`;
}

async function pageFlashcards(){
 const rows=await safeRows('flashcards',q=>q.eq('user_id',uid()).order('created_at',{ascending:false}));
 return `${pageHeader('Flashcards','Practice active recall with your own cards.',`<button class="btn primary" id="add-flashcard">＋ Create flashcard</button>`)}<div class="flash-grid">${rows.length?rows.map(f=>`<button class="flash-card" data-flip="${f.id}"><span class="eyebrow">TAP TO FLIP</span><b>${esc(f.front)}</b><small data-back="${esc(f.back)}">Reveal answer</small></button>`).join(''):emptyState('▱','No flashcards yet','Create your first question and answer card.')}</div>`;
}

async function pageQuizzes(){
 if(activeQuiz){
  const {data:quiz,error}=await supabase.from('quizzes').select('*').eq('id',activeQuiz).maybeSingle();if(error)throw error;
  const questions=await safeRows('quiz_questions',q=>q.eq('quiz_id',activeQuiz).order('created_at',{ascending:true}));
  const body=questions.length?`<div class="quiz-question-list">${questions.map((q,i)=>`<div class="quiz-question"><b>${i+1}. ${esc(q.question_text)}</b><small>${esc(q.question_type||'multiple_choice')}</small><p>${esc(Array.isArray(q.options)?q.options.join(' · '):JSON.stringify(q.options||[]))}</p><p class="muted">Correct answer: ${esc(q.correct_answer||'Not set')}</p><p class="muted">${esc(q.explanation||'')}</p></div>`).join('')}</div>`:emptyState('✓','No questions yet','Add your first question to this quiz.');
  return `${pageHeader(quiz?.title||'Quiz','Manage the questions in this quiz.',`<button class="btn secondary" id="back-quizzes">← All quizzes</button> <button class="btn primary" id="add-question">＋ Add question</button>`)}${card('Quiz questions',body)}`;
 }
 const rows=await safeRows('quizzes',q=>q.eq('user_id',uid()).order('created_at',{ascending:false}));
 const body=listRows(rows,q=>row(q.title,q.description,fmtDate(q.created_at),`<button class="text-button" data-view-quiz="${q.id}">View questions</button>`),'No quizzes yet','Create a quiz to check your understanding.');
 return `${pageHeader('Quizzes','Build practice quizzes from what you are learning.',`<button class="btn primary" id="add-quiz">＋ Create quiz</button>`)}${card('Your quizzes',body)}`;
}

async function pageVideos(){
 const rows=await safeRows('learning_videos',q=>q.order('created_at',{ascending:false}));
 return `${pageHeader('Learning videos','Watch learning videos saved in the StudyX library.',`<button class="btn primary" id="add-video">＋ Add YouTube video</button>`)}<div class="video-grid">${rows.length?rows.map(v=>`<article class="video-card"><div class="video-frame">${v.youtube_video_id?`<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(v.youtube_video_id)}" title="${esc(v.title)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>`:'<div class="video-placeholder">Video ID unavailable</div>'}</div><div class="video-info"><b>${esc(v.title)}</b><p>${esc(v.description||'')}</p><button class="text-button" data-save-video="${v.id}">Save to my videos</button></div></article>`).join(''):emptyState('▷','No learning videos yet','Add a YouTube video using its video ID. No videos are fabricated.')}</div>`;
}

async function pageMusic(){
 const rows=await safeRows('study_music',q=>q.order('created_at',{ascending:false}));
 return `${pageHeader('Study music','Play audio tracks that are available in your StudyX library.',`<button class="btn primary" id="add-music">＋ Add track</button>`)}${card('Music library',rows.length?`<div class="music-list">${rows.map((m,i)=>`<div class="music-row"><div class="music-art">♫</div><div class="music-meta"><b>${esc(m.title)}</b><small>${esc(m.artist||m.category||'Study music')}</small></div>${m.audio_url?`<button class="btn small secondary" data-play-audio="${i}">Play</button>`:'<span class="muted tiny">No audio URL</span>'}<span class="hidden-audio" data-audio-url="${esc(m.audio_url||'')}"></span></div>`).join('')}</div>`:emptyState('♫','No tracks yet','Add an audio URL you have permission to use.'))}`;
}

async function pageFriends(){
 const [requests,friendships]=await Promise.all([
  safeRows('friend_requests',q=>q.or(`sender_id.eq.${uid()},receiver_id.eq.${uid()}`).order('created_at',{ascending:false})),
  safeRows('friendship',q=>q.or(`user_id.eq.${uid()},friend_id.eq.${uid()}`))
 ]);
 return `${pageHeader('Friends','Connect with classmates and study partners.',`<button class="btn primary" id="send-request">＋ Send friend request</button>`)}${card('Friend connections',listRows(friendships,f=>row(`Friend ID: ${f.user_id===uid()?f.friend_id:f.user_id}`,'Accepted connection',fmtDate(f.created_at)),'No friends yet','When you connect with classmates, they will appear here.'))}${card('Friend requests',listRows(requests,r=>row(`Request ${r.sender_id===uid()?'sent':'received'}`,`Status: ${r.status}`,fmtDate(r.created_at),r.receiver_id===uid()&&String(r.status).toLowerCase()==='pending'?`<button class="text-button" data-accept-request="${r.id}">Accept</button>`:'')),'No requests','Friend requests will appear here.')}`;
}

async function pageGroups(){
 const groups=await safeRows('study_groups',q=>q.order('created_at',{ascending:false}));
 const body=listRows(groups,g=>{
  const meta=`${g.visibility||'private'} · owner ${g.owner_id===uid()?'you':g.owner_id.slice(0,8)+'…'}`;
  const action=g.owner_id===uid()?'<span class="tag">Owner</span>':(String(g.visibility).toLowerCase()==='public'?`<button class="text-button" data-join-group="${g.id}">Join group</button>`:'<span class="muted tiny">Private group</span>');
  return row(g.name,g.description,meta,action);
 },'No groups available','Create your first study group.');
 return `${pageHeader('Study groups','Find a public group or create a learning space.',`<button class="btn primary" id="create-group">＋ Create group</button>`)}${card('Available groups',body)}`;
}

async function pageRooms(){
 const rooms=await safeRows('study_rooms',q=>q.order('created_at',{ascending:false}));
 const body=listRows(rooms,r=>{
  const meta=`Status: ${r.room_status||'open'} · ${r.is_private?'Private':'Public'}`;
  const action=r.created_by===uid()?'<span class="tag">Owner</span>':`<button class="text-button" data-join-room="${r.id}">Join</button>`;
  return row(r.title,meta,fmtDate(r.created_at),action);
 },'No rooms yet','Create a text-based study room.');
 return `${pageHeader('Study rooms','Quiet, text-based spaces to study together. No camera or microphone.',`<button class="btn primary" id="create-room">＋ Create room</button>`)}${card('Study rooms',body)}`;
}

async function pageMessages(){
 if(activeConversation){
  const [convRes,memRes,msgs]=await Promise.all([
   supabase.from('conversations').select('*').eq('id',activeConversation).maybeSingle(),
   supabase.from('conversation_members').select('*').eq('conversation_id',activeConversation),
   safeRows('messages',q=>q.eq('conversation_id',activeConversation).order('created_at',{ascending:true}).limit(100))
  ]);
  if(convRes.error)throw convRes.error;if(memRes.error)throw memRes.error;
  const conv=convRes.data;const members=memRes.data||[];
  if(activeRealtimeChannel){await supabase.removeChannel(activeRealtimeChannel);activeRealtimeChannel=null;}
  activeRealtimeChannel=supabase.channel(`studyx-messages-${activeConversation}`).on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:`conversation_id=eq.${activeConversation}`},()=>{renderPage();}).subscribe();
  return `${pageHeader(conv?.title||'Conversation','Messages are visible only to conversation members.',`<button class="btn secondary" id="back-conversations">← All conversations</button>`)}${card('Conversation members',members.map(m=>`<span class="member-chip">${m.user_id===uid()?'You':m.user_id.slice(0,8)+'…'}</span>`).join(' '))}<div class="chat-panel"><div class="chat-messages">${msgs.length?msgs.map(m=>`<div class="chat-bubble ${m.sender_id===uid()?'mine':''}"><p>${esc(m.content)}</p><small>${m.sender_id===uid()?'You':m.sender_id.slice(0,8)+'…'} · ${fmtDate(m.created_at)}</small></div>`).join(''):emptyState('▤','No messages yet','Send the first message in this conversation.')}</div><form id="send-message-form" class="chat-compose"><input name="content" required placeholder="Write a message…"><button class="btn primary" type="submit">Send</button></form></div>`;
 }
 const memberships=await safeRows('conversation_members',q=>q.eq('user_id',uid()).order('joined_at',{ascending:false}));
 const ids=memberships.map(m=>m.conversation_id);
 let convs=[];if(ids.length){const {data,error}=await supabase.from('conversations').select('*').in('id',ids).order('updated_at',{ascending:false});if(error)throw error;convs=data||[];}
 return `${pageHeader('Messages','Private text conversations with your StudyX connections.',`<button class="btn primary" id="new-conversation">＋ New conversation</button>`)}${card('Your conversations',listRows(convs,c=>row(c.title||`${c.type||'Private'} conversation`,c.type||'Conversation',fmtDate(c.updated_at),`<button class="text-button" data-open-conversation="${c.id}">Open</button>`),'No conversations yet','Start a conversation with someone you know.'))}`;
}

async function pageNotifications(){
 const rows=await safeRows('notifications',q=>q.eq('user_id',uid()).order('created_at',{ascending:false}).limit(50));
 return `${pageHeader('Notifications','Updates related to your StudyX account.')}${card('Recent notifications',listRows(rows,n=>row(n.title,n.body,fmtDate(n.created_at),n.read_at?'<span class="tag">Read</span>':`<button class="text-button" data-read-notification="${n.id}">Mark read</button>`)),'No notifications','You will see account updates here.')}`;
}

async function pageFiles(){
 const rows=await safeRows('study_files',q=>q.eq('user_id',uid()).order('created_at',{ascending:false}));
 const bucket=prefs().bucket||'studyx-files';
 return `${pageHeader('My files','Upload private learning files to your configured Storage bucket.',`<button class="btn primary" id="upload-file">⇧ Upload file</button>`)}<div class="inline-message">Storage bucket in use: <b>${esc(bucket)}</b>. If this bucket has not been created in Supabase, uploads will show an error. Keep it private.</div>${card('Your files',listRows(rows,f=>row(f.file_name,`${f.mime_type||'File'} · ${Math.round((f.size_bytes||0)/1024)} KB`,fmtDate(f.created_at),`<button class="text-button" data-download-file="${esc(f.storage_path)}" data-file-name="${esc(f.file_name)}">Download</button>`)),'No files uploaded','Upload your first study document.')}`;
}

async function pagePomodoro(){
 return `${pageHeader('Focus timer','Use a simple focus session and record it to your study history.')}<div class="timer-card"><span class="eyebrow">POMODORO FOCUS</span><div class="timer-display" id="timer-display">25:00</div><div class="timer-controls"><button class="btn primary" id="timer-start">Start focus</button><button class="btn secondary" id="timer-pause" disabled>Pause</button><button class="btn ghost" id="timer-reset">Reset</button></div><p class="muted tiny">A completed session is saved to your StudyX study history.</p></div>`;
}

async function pageAI(){
 const endpoint=prefs().aiEndpoint||'';
 return `${pageHeader('AI study tutor','Get help understanding a topic. An AI service endpoint must be configured before replies can be generated.')}<div class="ai-notice">${endpoint?'AI endpoint configured. Do not send personal or sensitive information.':'AI is not connected yet. Add your secure server-side AI endpoint in Settings. Do not paste an AI secret key into this website.'}</div><div class="chat-panel ai-panel"><div class="chat-messages" id="ai-messages">${emptyState('✦','What are you learning today?','Ask a question after your secure AI endpoint is configured.')}</div><form id="ai-form" class="chat-compose"><input name="prompt" required placeholder="Ask a study question…" ${endpoint?'':'disabled'}><button class="btn primary" ${endpoint?'':'disabled'} type="submit">Ask tutor</button></form></div>`;
}

async function pageReports(){
 const rows=await safeRows('user_reports',q=>q.eq('reporter_id',uid()).order('created_at',{ascending:false}));
 return `${pageHeader('My reports','Review the reports you have submitted.',`<button class="btn primary" id="create-report">＋ Submit report</button>`)}${card('Submitted reports',listRows(rows,r=>row(r.reason,r.details,`${r.status||'submitted'} · ${fmtDate(r.created_at)}`)),'No reports submitted','Reports you submit will appear here.')}`;
}

async function pageAdmin(){
 const {data,error}=await supabase.from('user_roles').select('role').eq('user_id',uid()).maybeSingle();
 if(error)throw error;
 const isAdmin=String(data?.role||'').toLowerCase()==='admin';
 if(!isAdmin)return `${pageHeader('Admin center','Restricted area for the account assigned by the project owner.')}${emptyState('♙','Admin access not assigned','This account does not currently have an admin role. Admin permissions must be granted securely by the project owner; this page cannot grant its own role.')}`;
 const logs=await safeRows('moderation_logs',q=>q.order('created_at',{ascending:false}).limit(50));
 return `${pageHeader('Admin center','Moderation and platform oversight.')}${card('Moderation history',listRows(logs,l=>row(l.action,l.details,fmtDate(l.created_at)),'No moderation logs','Admin activity will appear here.'))}`;
}

async function pageSettings(){
 const p=prefs();
 return `${pageHeader('Settings','Manage your local StudyX app settings and integrations.')}<div class="settings-grid">${card('Storage settings',`<form id="storage-settings" class="form-stack">${formField('Private Storage bucket name','bucket','studyx-files') }<button class="btn primary" type="submit">Save bucket setting</button></form><p class="muted tiny">Create this bucket as Private in Supabase Storage and configure Storage policies before uploading files.</p>`, '')}${card('AI tutor connection',`<form id="ai-settings" class="form-stack">${formField('Secure AI endpoint URL','aiEndpoint','https://your-server.example.com/api/tutor','url',false)}<button class="btn primary" type="submit">Save AI endpoint</button></form><p class="muted tiny">Use a server-side endpoint that protects your AI provider key. Never use a provider secret directly in browser code.</p>`)}${card('Database connection',`<div class="setting-line"><span>Supabase project</span><b>${esc(cfg()?.url||'Not connected')}</b></div><button class="btn secondary" id="disconnect-supabase">Remove connection from this browser</button><p class="muted tiny">This removes the saved local connection only; it does not delete anything in Supabase.</p>`)}</div>`;
}

function bindPageEvents(){
 // Shared completion actions
 document.querySelectorAll('[data-complete-task]').forEach(b=>b.addEventListener('click',()=>updateTaskStatus(b.dataset.completeTask,'completed')));
 document.querySelectorAll('[data-toggle-task]').forEach(b=>b.addEventListener('click',()=>updateTaskStatus(b.dataset.toggleTask,String(b.dataset.status).toLowerCase()==='completed'?'pending':'completed')));
 document.querySelectorAll('[data-delete-task]').forEach(b=>b.addEventListener('click',()=>deleteRow('tasks',b.dataset.deleteTask)));
 document.querySelectorAll('[data-delete-subject]').forEach(b=>b.addEventListener('click',()=>deleteRow('subjects',b.dataset.deleteSubject)));
 document.querySelectorAll('[data-delete-note]').forEach(b=>b.addEventListener('click',()=>deleteRow('study_notes',b.dataset.deleteNote)));
 document.querySelectorAll('[data-edit-note]').forEach(b=>b.addEventListener('click',()=>editNote(b.dataset.editNote)));
 document.querySelectorAll('[data-flip]').forEach(b=>b.addEventListener('click',()=>{const s=b.querySelector('small');const back=s.dataset.back||'';const flipped=b.classList.toggle('flipped');s.textContent=flipped?back:'Reveal answer';}));
 document.querySelectorAll('[data-save-video]').forEach(b=>b.addEventListener('click',()=>saveVideo(b.dataset.saveVideo)));
 document.querySelectorAll('[data-play-audio]').forEach(b=>b.addEventListener('click',()=>playAudio(Number(b.dataset.playAudio))));
 document.querySelectorAll('[data-accept-request]').forEach(b=>b.addEventListener('click',()=>respondFriendRequest(b.dataset.acceptRequest)));
 document.querySelectorAll('[data-join-group]').forEach(b=>b.addEventListener('click',()=>joinGroup(b.dataset.joinGroup)));
 document.querySelectorAll('[data-join-room]').forEach(b=>b.addEventListener('click',()=>joinRoom(b.dataset.joinRoom)));
 document.querySelectorAll('[data-open-conversation]').forEach(b=>b.addEventListener('click',()=>{activeConversation=b.dataset.openConversation;renderPage();}));
 document.querySelectorAll('[data-read-notification]').forEach(b=>b.addEventListener('click',()=>markRead(b.dataset.readNotification)));
 document.querySelectorAll('[data-download-file]').forEach(b=>b.addEventListener('click',()=>downloadFile(b.dataset.downloadFile,b.dataset.fileName)));
 document.querySelectorAll('#page-content [data-page]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));

 document.querySelector('#profile-form')?.addEventListener('submit',saveProfile);
 document.querySelector('#add-subject')?.addEventListener('click',openSubjectModal);
 document.querySelector('#add-note')?.addEventListener('click',()=>openNoteModal());
 document.querySelector('#add-task')?.addEventListener('click',openTaskModal);
 document.querySelector('#add-flashcard')?.addEventListener('click',openFlashcardModal);
 document.querySelector('#add-quiz')?.addEventListener('click',openQuizModal);
 document.querySelectorAll('[data-view-quiz]').forEach(b=>b.addEventListener('click',()=>{activeQuiz=b.dataset.viewQuiz;renderPage();}));
 document.querySelector('#back-quizzes')?.addEventListener('click',()=>{activeQuiz=null;renderPage();});
 document.querySelector('#add-question')?.addEventListener('click',openQuestionModal);
 document.querySelector('#add-video')?.addEventListener('click',openVideoModal);
 document.querySelector('#add-music')?.addEventListener('click',openMusicModal);
 document.querySelector('#send-request')?.addEventListener('click',openFriendModal);
 document.querySelector('#create-group')?.addEventListener('click',openGroupModal);
 document.querySelector('#create-room')?.addEventListener('click',openRoomModal);
 document.querySelector('#new-conversation')?.addEventListener('click',openConversationModal);
 document.querySelector('#back-conversations')?.addEventListener('click',()=>{activeConversation=null;renderPage();});
 document.querySelector('#send-message-form')?.addEventListener('submit',sendMessage);
 document.querySelector('#create-report')?.addEventListener('click',openReportModal);
 document.querySelector('#upload-file')?.addEventListener('click',openUploadModal);
 document.querySelector('#timer-start')?.addEventListener('click',startTimer);
 document.querySelector('#timer-pause')?.addEventListener('click',pauseTimer);
 document.querySelector('#timer-reset')?.addEventListener('click',resetTimer);
 document.querySelector('#ai-form')?.addEventListener('submit',askAI);
 document.querySelector('#storage-settings')?.addEventListener('submit',saveStorageSettings);
 document.querySelector('#ai-settings')?.addEventListener('submit',saveAISettings);
 document.querySelector('#disconnect-supabase')?.addEventListener('click',disconnectSupabase);

 // Fill existing profile values into fields.
 if(currentPage==='profile' && currentProfile){const f=document.querySelector('#profile-form'); if(f){for(const k of ['display_name','username','email','avatar_url','bio'])if(f.elements[k])f.elements[k].value=currentProfile[k]||'';if(f.elements.is_profile_public)f.elements.is_profile_public.value=String(currentProfile.is_profile_public??false);}}
 if(currentPage==='settings'){const p=prefs();const f=document.querySelector('#storage-settings');if(f?.elements.bucket)f.elements.bucket.value=p.bucket||'studyx-files';const a=document.querySelector('#ai-settings');if(a?.elements.aiEndpoint)a.elements.aiEndpoint.value=p.aiEndpoint||'';}
}

async function saveProfile(e){e.preventDefault();const fd=new FormData(e.currentTarget);const patch={display_name:fd.get('display_name'),username:fd.get('username'),avatar_url:fd.get('avatar_url')||null,bio:fd.get('bio')||null,is_profile_public:fd.get('is_profile_public')==='true',updated_at:new Date().toISOString()};const {error}=await supabase.from('profiles').update(patch).eq('id',uid());if(error)toast(friendlyError(error),'error');else{await loadProfile();toast('Profile saved.','success');appShell();}}
function openSubjectModal(){showModal('Add a subject',`<form id="subject-form" class="form-stack">${formField('Subject name','name','e.g. Biology')}${formField('Color','color','#5B8DEF', 'text',false)}<button class="btn primary full">Save subject</button></form>`,()=>document.querySelector('#subject-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const {error}=await supabase.from('subjects').insert({user_id:uid(),name:fd.get('name'),color:fd.get('color')||'#5B8DEF'});if(error)toast(friendlyError(error),'error');else{closeModal();toast('Subject added.','success');renderPage();}}));}
function openNoteModal(note=null){showModal(note?'Edit note':'Create a study note',`<form id="note-form" class="form-stack">${formField('Title','title','Note title')}${formArea('Content','content','Write your study notes here…')}<button class="btn primary full">Save note</button></form>`,()=>{const f=document.querySelector('#note-form');if(note){f.elements.title.value=note.title||'';f.elements.content.value=note.content||'';}f.addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(f);const record={title:fd.get('title'),content:fd.get('content'),updated_at:new Date().toISOString()};const result=note?await supabase.from('study_notes').update(record).eq('id',note.id):await supabase.from('study_notes').insert({...record,user_id:uid()});if(result.error)toast(friendlyError(result.error),'error');else{closeModal();toast('Note saved.','success');renderPage();}});});}
async function editNote(id){const {data,error}=await supabase.from('study_notes').select('*').eq('id',id).maybeSingle();if(error)toast(friendlyError(error),'error');else if(data)openNoteModal(data);}
function openTaskModal(){showModal('Add a task',`<form id="task-form" class="form-stack">${formField('Task title','title','What do you need to do?')}${formArea('Description','description','Optional details')}${formField('Due date','due_at','','datetime-local',false)}${formSelect('Priority','priority',[['normal','Normal'],['high','High'],['low','Low']])}<button class="btn primary full">Save task</button></form>`,()=>document.querySelector('#task-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const record={user_id:uid(),title:fd.get('title'),description:fd.get('description'),due_at:fd.get('due_at')?new Date(fd.get('due_at')).toISOString():null,priority:fd.get('priority'),status:'pending'};const {error}=await supabase.from('tasks').insert(record);if(error)toast(friendlyError(error),'error');else{closeModal();toast('Task added.','success');renderPage();}}));}
async function updateTaskStatus(id,status){const {error}=await supabase.from('tasks').update({status,completed_at:status==='completed'?new Date().toISOString():null}).eq('id',id);if(error)toast(friendlyError(error),'error');else{toast('Task updated.','success');renderPage();}}
async function deleteRow(table,id){if(!confirm('Delete this item from your account?'))return;const {error}=await supabase.from(table).delete().eq('id',id);if(error)toast(friendlyError(error),'error');else{toast('Item deleted.','success');renderPage();}}
function openFlashcardModal(){showModal('Create a flashcard',`<form id="flash-form" class="form-stack">${formField('Front / question','front','Question or term')}${formArea('Back / answer','back','Answer or explanation')}<button class="btn primary full">Save flashcard</button></form>`,()=>document.querySelector('#flash-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const {error}=await supabase.from('flashcards').insert({user_id:uid(),front:fd.get('front'),back:fd.get('back')});if(error)toast(friendlyError(error),'error');else{closeModal();toast('Flashcard created.','success');renderPage();}}));}
function openQuizModal(){showModal('Create a quiz',`<form id="quiz-form" class="form-stack">${formField('Quiz title','title','e.g. Biology chapter 1')}${formArea('Description','description','What will this quiz cover?')}<button class="btn primary full">Create quiz</button></form>`,()=>document.querySelector('#quiz-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const {data,error}=await supabase.from('quizzes').insert({user_id:uid(),title:fd.get('title'),description:fd.get('description')}).select().single();if(error)toast(friendlyError(error),'error');else{closeModal();toast('Quiz created. Add questions in the next step of your quiz workflow.','success');renderPage();}}));}
function openQuestionModal(){showModal('Add a quiz question',`<form id="question-form" class="form-stack">${formArea('Question','question_text','Write the question')}${formField('Options (separate with | )','options','Option A | Option B | Option C')}${formField('Correct answer','correct_answer','Exact correct option')}${formArea('Explanation','explanation','Why is this the correct answer?')}<button class="btn primary full">Save question</button></form>`,()=>document.querySelector('#question-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const options=fd.get('options').split('|').map(x=>x.trim()).filter(Boolean);const {error}=await supabase.from('quiz_questions').insert({quiz_id:activeQuiz,question_text:fd.get('question_text'),question_type:'multiple_choice',options,correct_answer:fd.get('correct_answer'),explanation:fd.get('explanation')});if(error)toast(friendlyError(error),'error');else{closeModal();toast('Question added.','success');renderPage();}}));}

function openVideoModal(){showModal('Add a YouTube video',`<form id="video-form" class="form-stack">${formField('Video title','title','Video title')}${formField('YouTube video ID','youtube_video_id','The ID after v= in a YouTube URL')}${formArea('Description','description','Optional description')}<button class="btn primary full">Add video</button></form><p class="muted tiny">Example: for youtube.com/watch?v=abcdef, the video ID is abcdef.</p>`,()=>document.querySelector('#video-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const id=fd.get('youtube_video_id').trim();if(!/^[a-zA-Z0-9_-]{6,20}$/.test(id)){toast('Enter a valid YouTube video ID.','error');return;}const {error}=await supabase.from('learning_videos').insert({added_by:uid(),title:fd.get('title'),youtube_video_id:id,description:fd.get('description'),thumbnail_url:`https://img.youtube.com/vi/${id}/hqdefault.jpg`});if(error)toast(friendlyError(error),'error');else{closeModal();toast('Video added.','success');renderPage();}}));}
function openMusicModal(){showModal('Add a study music track',`<form id="music-form" class="form-stack">${formField('Title','title','Track title')}${formField('Artist / creator','artist','Creator name', 'text',false)}${formField('Audio URL','audio_url','https://…','url')}${formField('Category','category','Focus, calm, ambient…','text',false)}<button class="btn primary full">Add track</button></form>`,()=>document.querySelector('#music-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const {error}=await supabase.from('study_music').insert({added_by:uid(),title:fd.get('title'),artist:fd.get('artist'),audio_url:fd.get('audio_url'),category:fd.get('category')});if(error)toast(friendlyError(error),'error');else{closeModal();toast('Track added.','success');renderPage();}}));}
async function saveVideo(videoId){const {error}=await supabase.from('saved_videos').insert({user_id:uid(),video_id:videoId});if(error)toast(friendlyError(error),'error');else toast('Video saved to your library.','success');}
async function playAudio(index){const rows=await safeRows('study_music',q=>q.order('created_at',{ascending:false}));const url=rows[index]?.audio_url;if(!url){toast('This track has no audio URL.','error');return;}if(activeAudio){activeAudio.pause();activeAudio=null;}activeAudio=new Audio(url);activeAudio.play().catch(()=>toast('The audio URL could not be played. Check that it is public and supports browser playback.','error'));}
function openFriendModal(){showModal('Send a friend request',`<form id="friend-form" class="form-stack">${formField('Recipient user ID','receiver_id','Paste the other user UUID')}<button class="btn primary full">Send request</button></form><p class="muted tiny">For privacy, this starter app does not search other users because your current profiles policy only allows each user to read their own profile.</p>`,()=>document.querySelector('#friend-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const {error}=await supabase.from('friend_requests').insert({sender_id:uid(),receiver_id:fd.get('receiver_id').trim(),status:'pending'});if(error)toast(friendlyError(error),'error');else{closeModal();toast('Friend request sent.','success');renderPage();}}));}
async function respondFriendRequest(id){const {error}=await supabase.from('friend_requests').update({status:'accepted',responded_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',id);if(error)toast(friendlyError(error),'error');else{const {data:r}=await supabase.from('friend_requests').select('*').eq('id',id).maybeSingle();if(r){await supabase.from('friendship').insert({user_id:r.sender_id,friend_id:r.receiver_id});}toast('Request accepted.','success');renderPage();}}
function openGroupModal(){showModal('Create a study group',`<form id="group-form" class="form-stack">${formField('Group name','name','e.g. Biology study circle')}${formArea('Description','description','What will your group study?')}${formSelect('Visibility','visibility',[['public','Public'],['private','Private']])}<button class="btn primary full">Create group</button></form>`,()=>document.querySelector('#group-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const {data,error}=await supabase.from('study_groups').insert({owner_id:uid(),name:fd.get('name'),description:fd.get('description'),visibility:fd.get('visibility')}).select().single();if(error){toast(friendlyError(error),'error');return;}const {error:memberError}=await supabase.from('group_members').insert({group_id:data.id,user_id:uid(),member_role:'owner'});if(memberError)toast(`Group created, but owner membership could not be added: ${friendlyError(memberError)}`,'error');else toast('Study group created.','success');closeModal();renderPage();}));}
async function joinGroup(id){const {error}=await supabase.from('group_members').insert({group_id:id,user_id:uid(),member_role:'member'});if(error)toast(friendlyError(error),'error');else{toast('Joined the group.','success');renderPage();}}
function openRoomModal(){showModal('Create a text-based study room',`<form id="room-form" class="form-stack">${formField('Room title','title','Quiet focus room')}${formField('Group ID (optional)','group_id','Paste a group UUID if needed','text',false)}${formSelect('Room privacy','is_private',[['false','Public'],['true','Private']])}<button class="btn primary full">Create room</button></form>`,()=>document.querySelector('#room-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const {data,error}=await supabase.from('study_rooms').insert({created_by:uid(),title:fd.get('title'),group_id:fd.get('group_id')||null,is_private:fd.get('is_private')==='true',room_status:'open'}).select().single();if(error)toast(friendlyError(error),'error');else{await supabase.from('room_participants').insert({room_id:data.id,user_id:uid()});closeModal();toast('Study room created. Text-only mode is enabled.','success');renderPage();}}));}
async function joinRoom(id){const {error}=await supabase.from('room_participants').insert({room_id:id,user_id:uid()});if(error)toast(friendlyError(error),'error');else toast('Joined the study room.','success');}
function openConversationModal(){showModal('Start a conversation',`<form id="conversation-form" class="form-stack">${formField('Friend user ID','friend_id','Paste a friend UUID')}${formField('Conversation title','title','Study chat','text',false)}<button class="btn primary full">Create conversation</button></form><p class="muted tiny">Only create conversations with people you are allowed to contact. Their UUID is not their password or secret.</p>`,()=>document.querySelector('#conversation-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const friendId=fd.get('friend_id').trim();const {data:conv,error}=await supabase.from('conversations').insert({created_by:uid(),type:'direct',title:fd.get('title')||'Private conversation'}).select().single();if(error){toast(friendlyError(error),'error');return;}const {error:memErr}=await supabase.from('conversation_members').insert([{conversation_id:conv.id,user_id:uid(),member_role:'member'},{conversation_id:conv.id,user_id:friendId,member_role:'member'}]);if(memErr){toast(`Conversation created, but the second member could not be added: ${friendlyError(memErr)}`,'error');return;}closeModal();activeConversation=conv.id;renderPage();}));}
async function sendMessage(e){e.preventDefault();const content=new FormData(e.currentTarget).get('content').trim();if(!content)return;const {error}=await supabase.from('messages').insert({conversation_id:activeConversation,sender_id:uid(),content,message_type:'text'});if(error)toast(friendlyError(error),'error');else{e.currentTarget.reset();renderPage();}}
async function markRead(id){const {error}=await supabase.from('notifications').update({read_at:new Date().toISOString()}).eq('id',id);if(error)toast(friendlyError(error),'error');else renderPage();}
async function downloadFile(path,name){const bucket=prefs().bucket||'studyx-files';const {data,error}=await supabase.storage.from(bucket).createSignedUrl(path,60);if(error){toast(friendlyError(error),'error');return;}const a=document.createElement('a');a.href=data.signedUrl;a.download=name||'studyx-file';a.target='_blank';a.click();}
function openUploadModal(){showModal('Upload a study file',`<form id="upload-form" class="form-stack"><label>Choose file<input name="file" type="file" required></label>${formField('Note ID (optional)','note_id','Attach to a note if applicable','text',false)}<button class="btn primary full">Upload securely</button></form>`,()=>document.querySelector('#upload-form').addEventListener('submit',async e=>{e.preventDefault();const file=e.currentTarget.elements.file.files[0];if(!file)return;const bucket=prefs().bucket||'studyx-files';const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const path=`${uid()}/${Date.now()}-${safeName}`;const {error:upErr}=await supabase.storage.from(bucket).upload(path,file,{upsert:false,contentType:file.type||'application/octet-stream'});if(upErr){toast(friendlyError(upErr),'error');return;}const noteId=e.currentTarget.elements.note_id.value.trim()||null;const {error:rowErr}=await supabase.from('study_files').insert({user_id:uid(),note_id:noteId,file_name:file.name,storage_path:path,mime_type:file.type,size_bytes:file.size});if(rowErr)toast(`File uploaded, but metadata could not be saved: ${friendlyError(rowErr)}`,'error');else toast('File uploaded.','success');closeModal();renderPage();}));}
function openReportModal(){showModal('Submit a report',`<form id="report-form" class="form-stack">${formField('Reported user ID','reported_user_id','User UUID')}${formField('Reason','reason','Brief reason')}${formArea('Details','details','Add helpful context')}<button class="btn primary full">Submit report</button></form>`,()=>document.querySelector('#report-form').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const {error}=await supabase.from('user_reports').insert({reporter_id:uid(),reported_user_id:fd.get('reported_user_id'),reason:fd.get('reason'),details:fd.get('details'),status:'open'});if(error)toast(friendlyError(error),'error');else{closeModal();toast('Report submitted.','success');renderPage();}}));}
function saveStorageSettings(e){e.preventDefault();const p=prefs();p.bucket=new FormData(e.currentTarget).get('bucket').trim()||'studyx-files';localStorage.setItem(PREFS_KEY,JSON.stringify(p));toast('Storage setting saved in this browser.','success');}
function saveAISettings(e){e.preventDefault();const p=prefs();p.aiEndpoint=new FormData(e.currentTarget).get('aiEndpoint').trim();localStorage.setItem(PREFS_KEY,JSON.stringify(p));toast('AI endpoint setting saved.','success');renderPage();}
async function askAI(e){e.preventDefault();const prompt=new FormData(e.currentTarget).get('prompt');const endpoint=prefs().aiEndpoint;if(!endpoint)return;const area=document.querySelector('#ai-messages');area.insertAdjacentHTML('beforeend',`<div class="chat-bubble mine"><p>${esc(prompt)}</p><small>You · just now</small></div>`);try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${(await supabase.auth.getSession()).data.session?.access_token||''}`},body:JSON.stringify({message:prompt})});if(!response.ok)throw new Error(`AI service returned ${response.status}`);const data=await response.json();area.insertAdjacentHTML('beforeend',`<div class="chat-bubble"><p>${esc(data.reply||data.answer||data.message||'The AI service returned no reply.')}</p><small>StudyX AI · just now</small></div>`);e.currentTarget.reset();}catch(err){toast(`AI tutor could not respond: ${friendlyError(err)}`,'error');}}
function updateTimerDisplay(){const d=document.querySelector('#timer-display');if(d)d.textContent=`${String(Math.floor(timerSeconds/60)).padStart(2,'0')}:${String(timerSeconds%60).padStart(2,'0')}`;}
function startTimer(){if(timerInterval)return;const start=document.querySelector('#timer-start');const pause=document.querySelector('#timer-pause');if(start)start.disabled=true;if(pause)pause.disabled=false;if(!timerStartedAt)timerStartedAt=new Date();timerInterval=setInterval(async()=>{timerSeconds--;updateTimerDisplay();if(timerSeconds<=0){clearInterval(timerInterval);timerInterval=null;timerSeconds=0;timerStartedAt=null;if(start)start.disabled=false;if(pause)pause.disabled=true;const {error}=await supabase.from('study_sessions').insert({user_id:uid(),title:'Pomodoro focus session',started_at:new Date(Date.now()-25*60*1000).toISOString(),ended_at:new Date().toISOString(),duration_seconds:1500});if(error)toast(friendlyError(error),'error');else toast('Focus session completed and saved!','success');}},1000);}
function pauseTimer(){if(timerInterval){clearInterval(timerInterval);timerInterval=null;}const start=document.querySelector('#timer-start');const pause=document.querySelector('#timer-pause');if(start)start.disabled=false;if(pause)pause.disabled=true;}
function resetTimer(){pauseTimer();timerSeconds=25*60;timerStartedAt=null;updateTimerDisplay();}

function disconnectSupabase(){if(!confirm('Remove the saved Supabase connection from this browser? This does not delete the Supabase project or its data.'))return;localStorage.removeItem(CONFIG_KEY);supabase=null;currentUser=null;currentProfile=null;shellSetup();}

async function boot(){
 setTheme(currentTheme);
 const configuration=cfg();
 if(!configuration){shellSetup();return;}
 try{initClient(configuration);}catch(e){shellSetup();toast(friendlyError(e),'error');return;}
 if(!authListenerRegistered){
  supabase.auth.onAuthStateChange((event,sessionNow)=>{
   setTimeout(async()=>{
    if(sessionNow?.user){currentUser=sessionNow.user;await ensureProfile(currentUser);if(!document.querySelector('.app-shell'))appShell();}
    else{currentUser=null;currentProfile=null;authScreen();}
   },0);
  });
  authListenerRegistered=true;
 }
 const {data:{session},error}=await supabase.auth.getSession();
 if(error){toast(friendlyError(error),'error');authScreen();return;}
 if(!session){authScreen();return;}
 currentUser=session.user;await ensureProfile(currentUser);appShell();
}

boot().catch(error=>{root.innerHTML=`<div class="setup-wrap"><div class="setup-card"><h1>StudyX could not start</h1><p>${esc(friendlyError(error))}</p><button class="btn primary" onclick="location.reload()">Reload</button></div></div>`;});
