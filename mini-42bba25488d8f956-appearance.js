'use strict';
(()=>{
  const nav=document.querySelector('.tabs');
  function updateNavigationInset(){
    if(nav)document.documentElement.style.setProperty('--nav-height',`${Math.ceil(nav.getBoundingClientRect().height)}px`);
  }
  updateNavigationInset();
  if(nav&&typeof ResizeObserver==='function')new ResizeObserver(updateNavigationInset).observe(nav);
  window.addEventListener('resize',updateNavigationInset);
  const app=window.Telegram?.WebApp;
  if(!app)return;
  function updateTheme(){
    if(app.colorScheme==='light'||app.colorScheme==='dark')document.documentElement.dataset.theme=app.colorScheme;
    // Keep Telegram's surrounding chrome aligned with the Jarvis identity.
    try{
      if(app.isVersionAtLeast?.('6.9'))app.setHeaderColor?.('#030b14');
      if(app.isVersionAtLeast?.('6.1'))app.setBackgroundColor?.('#030b14');
      if(app.isVersionAtLeast?.('7.10'))app.setBottomBarColor?.('#030b14');
    }catch{}
  }
  updateTheme();
  app.onEvent?.('themeChanged',updateTheme);
})();
