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
