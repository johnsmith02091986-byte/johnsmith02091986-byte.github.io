'use strict';
(() => {
  const button=document.getElementById('add-home');
  let installed=false,configured=false,timer=null;
  function added(){
    installed=true;button.disabled=true;button.textContent='Ярлык добавлен';
    clearTimeout(timer);
    setStatus('Telegram подтвердил, что ярлык добавлен. Проверь главный экран телефона.');
  }
  function update(){
    button.hidden=false;
    if(configured)return;
    const app=window.Telegram?.WebApp;
    if(!app?.initData){
      button.onclick=()=>setStatus('Открой Джарвис внутри Telegram через кнопку бота, затем нажми «Создать ярлык».');
      return;
    }
    if(!app.isVersionAtLeast?.('8.0')||typeof app.addToHomeScreen!=='function'){
      button.onclick=()=>setStatus('Обнови Telegram на телефоне и открой Джарвис заново: эта версия не поддерживает создание ярлыка.',true);
      return;
    }
    configured=true;
    app.onEvent?.('homeScreenAdded',added);
    function checkStatus(callback){
      try{app.checkHomeScreenStatus?.(callback);}catch{}
    }
    checkStatus(status=>{
      if(installed)return;
      installed=status==='added';button.disabled=installed||status==='unsupported';
      button.textContent=installed?'Ярлык уже добавлен':status==='unsupported'?'Ярлык недоступен на этом устройстве':'Создать ярлык';
    });
    button.onclick=()=>{
      if(installed||button.disabled)return;
      try{app.addToHomeScreen();}
      catch(error){setStatus('Telegram не смог запросить создание ярлыка на этом устройстве.',true);return;}
      if(installed)return;
      setStatus('Запрос добавления ярлыка передан Telegram. Ожидаем подтверждение.');
      clearTimeout(timer);
      timer=setTimeout(()=>{
        if(installed)return;
        setStatus('Telegram пока не подтвердил создание ярлыка. Проверь главный экран телефона. Если значка нет и окно добавления не появилось, проверь обновление Telegram и разрешение на создание ярлыков в настройках телефона.',true);
        checkStatus(status=>{
          if(status==='added'){added();return;}
          if(status==='unsupported'){
            button.disabled=true;button.textContent='Ярлык недоступен на этом устройстве';
            setStatus('Telegram сообщил, что создание ярлыка здесь не поддерживается.',true);
          }
        });
      },8000);
    };
  }
  window.addEventListener('pa:state',update);
  update();
})();
