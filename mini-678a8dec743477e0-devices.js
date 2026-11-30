'use strict';
let mobileCodeTimer=null;
async function mobileList(){
  const response=await paFetch('/api/devices');
  const data=await response.json();if(!response.ok)throw Error(data.error||'Не удалось загрузить телефоны.');
  const container=$('mobile-devices');container.replaceChildren();
  for(const device of data.devices){
    const row=el('div');row.append(el('p',device.name));
    const revoke=el('button','Отключить телефон');revoke.type='button';
    revoke.onclick=async()=>{
      if(!window.confirm('Отозвать доступ телефона «'+device.name+'»?'))return;
      revoke.disabled=true;
      try{await mobileMutation('/api/devices/revoke',{device:device.id});await mobileList();}
      catch(error){setStatus(error.message,true);revoke.disabled=false;}
    };
    row.append(revoke);container.append(row);
  }
  if(!data.devices.length)container.append(el('p','Подключённых телефонов пока нет.','muted'));
}
async function mobileMutation(path,value){
  const response=await paFetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':state.csrf},body:JSON.stringify(value)});
  const data=await response.json();if(!response.ok)throw Error(data.error||'Не удалось выполнить действие.');return data;
}
window.addEventListener('pa:state',()=>{$('mobile-panel').hidden=!state?.mobile_available;});
$('mobile-panel').ontoggle=()=>{if($('mobile-panel').open)mobileList().catch(error=>setStatus(error.message,true));};
$('mobile-code').onclick=async()=>{
  const button=$('mobile-code');button.disabled=true;
  try{
    const result=await mobileMutation('/api/devices/code',{});
    $('mobile-code-value').value=result.code;$('mobile-code-result').hidden=false;
    $('mobile-code-status').textContent='Вставь код в APK Джарвиса. Не отправляй код в чат.';
    clearTimeout(mobileCodeTimer);
    mobileCodeTimer=setTimeout(()=>{$('mobile-code-value').value='';$('mobile-code-result').hidden=true;},Math.max(0,result.expires_at*1000-Date.now()));
  }catch(error){setStatus(error.message,true);}finally{button.disabled=false;}
};
$('mobile-code-copy').onclick=async()=>{
  const value=$('mobile-code-value').value;if(!value)return;
  try{await navigator.clipboard.writeText(value);$('mobile-code-status').textContent='Код скопирован. Открой APK Джарвиса и вставь его.';}
  catch(_){$('mobile-code-value').focus();$('mobile-code-value').select();$('mobile-code-status').textContent='Выделенный код можно скопировать вручную.';}
};
window.addEventListener('pagehide',()=>{clearTimeout(mobileCodeTimer);$('mobile-code-value').value='';$('mobile-code-result').hidden=true;});
