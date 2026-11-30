'use strict';
function connectionDelay(milliseconds, signal) {
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(new DOMException('Aborted','AbortError'));return;}
    const aborted=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));};
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',aborted);resolve();},milliseconds);
    signal?.addEventListener('abort',aborted,{once:true});
  });
}
async function paRead(url,{headers,signal,onRetry=()=>{},wait=connectionDelay,fetcher=fetch}={}) {
  let delay=1000;
  for(;;){
    if(signal?.aborted)throw new DOMException('Aborted','AbortError');
    try {
      const response=await fetcher(url,{method:'GET',headers,signal});
      const offline=response.status===404&&response.headers?.get('ngrok-error-code')==='ERR_NGROK_3200';
      if(![502,503,504].includes(response.status)&&!offline){
        if(response.ok)await response.clone().arrayBuffer();
        return response;
      }
      // Release a failed response before waiting for the next connection.
      if(response.body)await response.body.cancel();
    } catch(error){
      if(signal?.aborted||error.name==='AbortError')throw error;
      if(!(error instanceof TypeError))throw error;
    }
    onRetry();
    await wait(delay,signal);
    delay=Math.min(30000,delay*2);
  }
}
if(typeof module!=='undefined')module.exports={paRead};

;
'use strict';
const $ = id => document.getElementById(id);
const titles = {notes:'Заметки', tasks:'Задачи', reminders:'Напоминания'};
const descriptions = {notes:'Сохраните мысль, чтобы вернуться к ней позже.',tasks:'Освободите голову. Следующий шаг уже здесь.',reminders:'Важное случится вовремя. Часовой пояс — Москва.'};
let state = null, tab = 'notes', editing = null, operation = null, actionMode = null, busy = false;
let paSession = null, paMode = null;
let editorInitial = '';
const paApiOrigin = document.querySelector('meta[name="jarvis-api-origin"]')?.content || '';
async function paRequest(url,options={}) {
  if(!/^\/api\/(?:mode|session|state|action|devices(?:\/(?:code|revoke))?|transcribe(?:\/(?:auto|notes|tasks|reminders))?)$/.test(url))throw Error('Недопустимый адрес API.');
  if(paApiOrigin&&!/^https:\/\/[a-z0-9-]+\.ngrok-free\.(?:dev|app)$/.test(paApiOrigin))throw Error('Недопустимая настройка подключения.');
  return fetch(paApiOrigin+url,{...options,credentials:'omit',redirect:'error',headers:{...options.headers,'ngrok-skip-browser-warning':'1'}});
}
function paHeaders(headers={}) {return paSession?{...headers,Authorization:`Bearer ${paSession}`}:headers;}
async function ensureAccess() {
  if(paMode===null){const response=await paRead('/api/mode',{onRetry:reconnecting,fetcher:paRequest});if(!response.ok)throw Error('Не удалось подключиться к Джарвису.');paMode=await response.json();}
  if(!paMode.telegram||paSession)return;
  const app=window.Telegram?.WebApp;
  if(!app?.initData)throw Error('Открой Джарвиса кнопкой «Открыть Джарвис» в чате своего Telegram-бота.');
  app.ready();app.expand();
  const response=await paRequest('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:app.initData})});
  const data=await response.json();if(!response.ok)throw Error(data.error||'Не удалось подтвердить Telegram-аккаунт.');
  paSession=data.session;
}
async function paFetch(url,options={}) {
  await ensureAccess();
  const headers=paHeaders(options.headers);
  const response=options.method&&options.method!=='GET'
    ?await paRequest(url,{...options,headers})
    :await paRead(url,{headers,signal:options.signal,onRetry:reconnecting,fetcher:paRequest});
  if(response.status===401){paSession=null;throw Error('Сеанс истёк. Закрой и снова открой Джарвиса через меню бота.');}
  return response;
}
function el(tag, text, cls) { const node=document.createElement(tag); if(text!==undefined)node.textContent=text; if(cls)node.className=cls; return node; }
function options(select, items, empty) {select.replaceChildren(new Option(empty,''), ...items.map(i=>new Option(i.name,String(i.id))));}
function topicsFor(module) {return state.topics.filter(t=>String(t.module_id)===String(module));}
function localInput(timestamp) {
  if(!timestamp)return '';
  const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(timestamp*1000));
  return parts.replace(' ','T');
}
function dateLabel(timestamp) {return timestamp?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(timestamp*1000))+' · МСК':'Без срока';}
async function load() {
  const response=await paFetch('/api/state'); if(!response.ok)throw Error('Не удалось загрузить записи. Повтори попытку.');
  state=await response.json();
  $('add').disabled=false;
  window.dispatchEvent(new Event('pa:state'));
  const module=$('module').value;
  options($('module'),state.modules,'Все разделы'); $('module').value=module;
  render();
}
function setStatus(message,error=false) {const node=$('status');node.replaceChildren();if(message)node.append(el('p',message,error?'error':'notice'));}
function reconnecting(){setStatus('Восстанавливаю соединение… Текст в открытой форме остаётся на месте.');}
function render() {
  $('title').textContent=titles[tab]; $('subtitle').textContent=descriptions[tab];
  const sectionLabel=document.querySelector('.voice-section-label');
  if(sectionLabel)sectionLabel.textContent={notes:'Продиктовать заметку',tasks:'Продиктовать задачу',reminders:'Продиктовать напоминание'}[tab];
  const addLabel={notes:'Новая заметка',tasks:'Новая задача',reminders:'Новое напоминание'}[tab];
  $('add').setAttribute('aria-label',addLabel);$('add').setAttribute('title',addLabel);
  const footer=document.querySelector('.footnote');
  if(footer)footer.textContent=state.demo?'Тестовый режим · Записи не попадут в основной Джарвис.':'Напоминания приходят в чат с Джарвисом.';
  $('module-label').hidden=tab!=='notes'; $('topic-label').hidden=tab!=='notes';
  $('history-panel').hidden=tab!=='reminders';
  document.querySelectorAll('[data-tab]').forEach(b=>{if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  const q=$('search').value.trim().toLocaleLowerCase('ru');
  const rows=state[tab].filter(r=>(!q||r.body.toLocaleLowerCase('ru').includes(q)||String(r.id)===q.replace('№',''))&&(tab!=='notes'||(!$('module').value||String(r.module_id)===$('module').value)&&(!$('topic').value||String(r.topic_id)===$('topic').value)));
  if(tab==='reminders')rows.sort((a,b)=>a.due_at-b.due_at);
  $('count').textContent=`Записей: ${rows.length}`;
  $('cards').replaceChildren(...rows.map(card));
  if(!rows.length){
    const filtered=!!q||(tab==='notes'&&!!($('module').value||$('topic').value));
    const box=el('div',undefined,'empty');
    box.append(el('div',tab==='notes'?'▤':tab==='tasks'?'☑':'◷','empty-symbol'),
      el('h2',filtered?'Ничего не найдено':`Здесь будут ${titles[tab].toLowerCase()}`),
      el('p',filtered?'Попробуйте другие слова или сбросьте фильтры.':'Добавьте запись голосом или напишите её — она останется под рукой.'));
    const action=el('button',filtered?'Сбросить фильтры':'Добавить запись',filtered?undefined:'primary');
    action.onclick=filtered?()=>{$('search').value='';$('module').value='';options($('topic'),[],'Все темы');render();}:()=>openEditor();
    box.append(action);$('cards').append(box);
  }
  $('history').replaceChildren(...state.history.map(r=>el('p',`№${r.id} · ${dateLabel(r.due_at)} · попытка ${r.attempt} · ${r.state}`)));
  if(!state.history.length)$('history').append(el('p','Попыток доставки пока нет.','muted'));
}
function card(row) {
  const box=el('article',undefined,'card'), meta=el('div',undefined,'meta');
  meta.append(el('span',`№${row.id}`));
  if(tab==='notes') {const section=state.modules.find(m=>m.id===row.module_id),topic=state.topics.find(t=>t.id===row.topic_id);meta.append(el('span',section?.name||'Без раздела','pill'));if(topic)meta.append(el('span',topic.name));}
  else meta.append(el('span',dateLabel(row.due_at),'pill'));
  if(tab==='reminders')meta.append(el('span',row.repeat_month_day?`${row.repeat_month_day} числа каждого месяца`:row.repeat_days===1?'Ежедневно':row.repeat_days===7?'Еженедельно':'Однократно'));
  const body=el('p',row.body,'body');body.tabIndex=0;
  box.append(meta,body);
  const actions=el('div',undefined,'card-actions');
  function button(title,action,cls,parent=actions){const b=el('button',title,cls);b.onclick=action;parent.append(b);}
  button(tab==='reminders'?'Перенести':'Редактировать',()=>openEditor(row));
  if(tab==='tasks')button('Выполнено',()=>confirmAction(row,'complete','Завершить задачу?'));
  if(tab==='reminders'&&!row.repeat_days&&!row.repeat_month_day)button('Выполнено',()=>confirmAction(row,'done','Завершить напоминание?'));
  const more=el('details',undefined,'card-more'),summary=el('summary','Ещё');
  summary.setAttribute('aria-label',`Ещё действия с записью №${row.id}`);
  const extra=el('div',undefined,'card-more-actions');
  if(tab==='notes')button('В архив',()=>confirmAction(row,'archive','Убрать заметку в архив?'),undefined,extra);
  button(tab==='reminders'?'Отменить':'Удалить',()=>confirmAction(row,tab==='reminders'?'cancel':'delete',tab==='reminders'?'Отменить напоминание?':'Удалить запись?'),'danger',extra);
  more.append(summary,extra);actions.append(more);
  box.append(actions);return box;
}
function editorSnapshot(){return JSON.stringify(['body','due','repeat','edit-module','edit-topic'].map(id=>$(id).value));}
function openEditor(row=null,{focus=true}={}) {
  if(busy||!state)return;
  editing=row;actionMode=row?(tab==='reminders'?'reschedule':'edit'):'create';operation=crypto.randomUUID();
  $('editor').reset();$('form-error').textContent='';
  $('transcript-panel').hidden=true;
  $('editor-title').textContent=row?(tab==='reminders'?'Перенести напоминание':'Редактировать запись'):{notes:'Новая заметка',tasks:'Новая задача',reminders:'Новое напоминание'}[tab];
  $('body').value=row?.body||''; $('body-field').hidden=actionMode==='reschedule';$('body').required=actionMode!=='reschedule';
  $('note-fields').hidden=tab!=='notes'||!!row;
  options($('edit-module'),state.modules,'Без раздела');options($('edit-topic'),[],'Без темы');
  $('date-fields').hidden=tab==='notes';$('due').required=tab==='reminders';$('due').value=localInput(row?.due_at);
  $('repeat-field').hidden=tab!=='reminders'||!!row;$('repeat-hint').hidden=true;
  $('list-screen').hidden=true;$('editor-screen').hidden=false;
  document.querySelector('.tabs').hidden=true;
  window.Telegram?.WebApp?.BackButton?.show?.();
  editorInitial=editorSnapshot();
  if(focus)(actionMode==='reschedule'?$('due'):$('body')).focus();
  else{$('editor-title').tabIndex=-1;$('editor-title').focus();}
}
function closeEditor({force=false}={}){
  if(busy)return;
  if(!force&&editorSnapshot()!==editorInitial){
    const dialog=$('discard-confirm');
    if(dialog.open)return;
    dialog.returnValue='';dialog.showModal();
    dialog.addEventListener('close',()=>{if(dialog.returnValue==='discard')closeEditor({force:true});},{once:true});
    return;
  }
  $('editor-screen').hidden=true;$('list-screen').hidden=false;document.querySelector('.tabs').hidden=false;
  window.Telegram?.WebApp?.BackButton?.hide?.();$('add').focus();
}
async function post(payload) {
  const response=await paFetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':state.csrf},body:JSON.stringify(payload)});
  const data=await response.json();if(!response.ok)throw Error(data.error||'Не удалось сохранить запись.');
}
async function confirmAction(row,action,title){
  if(busy)return;
  const kind=tab,dialog=$('confirm');$('confirm-title').textContent=title;$('confirm-body').textContent=row.body;dialog.returnValue='';
  dialog.showModal();
  dialog.addEventListener('close',async()=>{if(dialog.returnValue!=='yes')return;busy=true;
    try{await post({kind,action,id:row.id});
      try{await load();setStatus('Действие выполнено.');}
      catch(error){setStatus('Действие выполнено, но список не обновился. Повторите загрузку.',true);const retry=el('button','Обновить список');retry.onclick=start;$('status').append(retry);}
    }catch(error){setStatus(error.message,true);}finally{busy=false;window.dispatchEvent(new Event('pa:state'));}
  },{once:true});
}
$('editor').onsubmit=async event=>{
  event.preventDefault();if(busy)return;
  const payload={kind:tab,action:actionMode};
  if(editing)payload.id=editing.id;else payload.operation=operation;
  if(actionMode!=='reschedule')payload.text=$('body').value;
  if(tab!=='notes')payload.due=$('due').value;
  if(tab==='notes'&&!editing){payload.module=$('edit-module').value?Number($('edit-module').value):null;payload.topic=$('edit-topic').value?Number($('edit-topic').value):null;}
  if(tab==='reminders'&&!editing)payload.repeat=$('repeat').value;
  busy=true;$('save').disabled=true;$('form-error').textContent='';
  try{await post(payload);busy=false;closeEditor({force:true});busy=true;
    try{await load();setStatus('Запись сохранена.');}
    catch(error){setStatus('Запись сохранена, но список не обновился. Повторите загрузку.',true);const retry=el('button','Обновить список');retry.onclick=start;$('status').append(retry);}
  }
  catch(error){$('form-error').textContent=error.message;}
  finally{busy=false;$('save').disabled=false;window.dispatchEvent(new Event('pa:state'));}
};
$('back').onclick=closeEditor;$('discard').onclick=closeEditor;$('add').onclick=()=>openEditor();
$('search').oninput=()=>state&&render();$('topic').onchange=render;
$('module').onchange=()=>{options($('topic'),topicsFor($('module').value),'Все темы');render();};
$('edit-module').onchange=()=>options($('edit-topic'),topicsFor($('edit-module').value),'Без темы');
$('repeat').onchange=()=>{$('repeat-hint').hidden=$('repeat').value!=='monthly';};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{if(busy)return;tab=b.dataset.tab;$('search').value='';setStatus('');if(state)render();else start();});
async function start(){setStatus('Загрузка записей…');try{await load();setStatus('');}catch(error){setStatus(error.message,true);const retry=el('button','Повторить загрузку');retry.onclick=start;$('status').append(retry);}}
$('add').disabled=true;
window.Telegram?.WebApp?.BackButton?.onClick?.(()=>{if(!$('editor-screen').hidden)closeEditor();});
start();
