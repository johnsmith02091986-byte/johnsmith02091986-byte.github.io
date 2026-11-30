'use strict';
// Capture is started only by an explicit button press. Audio stays in memory.
let voiceEpoch=0, voiceRecorder=null, voiceStream=null, voiceTimer=null, voiceTimeout=null, voiceRequest=null;
function voiceAvailable(){
  const available=!!(state?.voice_available&&navigator.mediaDevices?.getUserMedia&&window.MediaRecorder);
  $('voice-start').disabled=!available||busy;
  $('voice-auto').disabled=!available||busy;
  $('voice-help').textContent=available?'До 55 секунд. Сначала проверьте расшифровку, затем сохраните запись.':'Запись в этом браузере или локальное распознавание недоступны. Голосовой ввод в боте сохраняется.';
}
window.addEventListener('pa:state',voiceAvailable);
function releaseVoice(){
  clearInterval(voiceTimer);clearTimeout(voiceTimeout);
  voiceTimer=voiceTimeout=null;
  if(voiceStream)voiceStream.getTracks().forEach(track=>track.stop());
  voiceStream=null;
}
function cancelVoice(){
  voiceEpoch++;
  if($('select-kind').open)$('select-kind').close('cancel');
  if(voiceRecorder?.state==='recording')voiceRecorder.stop();
  voiceRecorder=null;
  voiceRequest?.abort();voiceRequest=null;
  releaseVoice();busy=false;$('voice-panel').hidden=true;$('add').disabled=false;voiceAvailable();
}
function stopVoice(){if(voiceRecorder?.state==='recording'){$('voice-stop').disabled=true;$('voice-status').textContent='Распознаю запись…';voiceRecorder.stop();releaseVoice();}}
async function startVoice(requestedKind){
  if(busy||!state)return;
  const epoch=++voiceEpoch, kind=requestedKind||tab;
  let chunks=[],byteCount=0;
  busy=true;voiceAvailable();$('add').disabled=true;
  $('voice-panel').hidden=false;$('voice-stop').disabled=true;$('voice-status').textContent='Разрешите доступ к микрофону…';
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if(epoch!==voiceEpoch){stream.getTracks().forEach(t=>t.stop());return;}
    voiceStream=stream;
    const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(type=>MediaRecorder.isTypeSupported(type));
    if(!mime)throw Error('Браузер не поддерживает запись в подходящем формате. Используйте голосовой ввод в боте.');
    const recorder=new MediaRecorder(stream,{mimeType:mime});voiceRecorder=recorder;
    recorder.ondataavailable=event=>{if(epoch!==voiceEpoch)return;if(event.data.size){chunks.push(event.data);byteCount+=event.data.size;if(byteCount>8*1024*1024)cancelWithError('Запись слишком большая. Попробуйте более короткую фразу.');}};
    recorder.onerror=()=>cancelWithError('Ошибка микрофона. Повторите запись.');
    recorder.onstop=async()=>{
      if(epoch!==voiceEpoch)return;
      releaseVoice();voiceRecorder=null;$('voice-stop').disabled=true;$('voice-status').textContent='Распознаю запись…';
      try{
        const blob=new Blob(chunks,{type:mime});chunks=[];
        if(!blob.size)throw Error('Пустая запись. Попробуйте ещё раз.');
        voiceRequest=new AbortController();
        const response=await paRequest(`/api/transcribe/${kind}`,{method:'POST',headers:paHeaders({'Content-Type':mime,'X-CSRF-Token':state.csrf}),body:blob,signal:voiceRequest.signal});
        let draft=await response.json();
        if(epoch!==voiceEpoch)return;
        if(!response.ok)throw Error(draft.error||'Не удалось распознать запись.');
        if(draft.choice_required){
          const dialog=$('select-kind');dialog.returnValue='';dialog.showModal();
          await new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
          if(epoch!==voiceEpoch)return;
          const selected=draft.choices[dialog.returnValue];
          if(!selected){cancelVoice();return;}
          draft=selected;
        }
        if(draft.kind)tab=draft.kind;
        busy=false;$('voice-panel').hidden=true;$('add').disabled=false;voiceAvailable();
        render();openEditor(null,{focus:false});$('body').value=draft.text;$('due').value=draft.due||'';$('repeat').value=draft.repeat||'once';
        $('repeat-hint').hidden=draft.repeat!=='monthly';
        $('transcript-panel').hidden=false;$('transcript').textContent=draft.transcript;
        $('form-error').textContent=draft.clarify||'';
      }catch(error){if(epoch===voiceEpoch)cancelWithError(error.message||'Не удалось отправить запись на распознавание.');}
      finally{if(epoch===voiceEpoch){voiceRequest=null;busy=false;voiceAvailable();}}
    };
    function cancelWithError(message){if(epoch!==voiceEpoch)return;cancelVoice();setStatus(message,true);}
    recorder.start(1000);$('voice-stop').disabled=false;
    const started=Date.now();$('voice-status').textContent='Запись · 0 с. Произнесите команду и нажмите «Остановить».';
    voiceTimer=setInterval(()=>{$('voice-status').textContent=`Запись · ${Math.floor((Date.now()-started)/1000)} с. Нажмите «Остановить».`;},1000);
    voiceTimeout=setTimeout(stopVoice,55000);
  }catch(error){if(epoch===voiceEpoch){cancelVoice();setStatus(error.name==='NotAllowedError'?'Микрофон недоступен или разрешение не выдано. Разрешите доступ в браузере и повторите.':error.message||'Не удалось включить микрофон.',true);}}
}
$('voice-start').onclick=()=>startVoice(tab);$('voice-auto').onclick=()=>startVoice('auto');$('voice-stop').onclick=stopVoice;$('voice-cancel').onclick=cancelVoice;
window.addEventListener('pagehide',()=>{cancelVoice();});
voiceAvailable();
