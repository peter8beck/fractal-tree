'use strict';
/* Optional camera input. No frame is sent to a server. The pinned library,
   WASM and model are loaded only after the visitor enables the camera. */
(function(){
 const SDK='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
 const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
 const edges=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
 const avg=(p,indices)=>indices.reduce((a,i)=>({x:a.x+p[i].x/indices.length,y:a.y+p[i].y/indices.length}),{x:0,y:0});
 function classify(p,aspect,previous){
  const distance=(a,b)=>Math.hypot((p[a].x-p[b].x)*aspect,p[a].y-p[b].y);
  const palm=Math.max(.001,(distance(0,9)+distance(5,17))*.5);
  const pinch=distance(4,8)/palm;
  if(pinch<(previous===1?.38:.27))return {sign:1,...avg(p,[4,8])};
  const extended=[[8,6],[12,10],[16,14],[20,18]].filter(([tip,joint])=>{
   return distance(tip,0)>distance(joint,0)*(previous===-1?1.10:1.19);
  }).length;
  if(extended>=3&&pinch>.45)return {sign:-1,...avg(p,[0,5,9,13,17])};
  return {sign:0,...avg(p,[0,5,9,13,17])};
 }
 function setup(control,onChange){
  const $=id=>document.getElementById(id);
  const button=$('handToggle'),status=$('handStatus'),preview=$('handPreview'),help=$('handHelp'),video=$('handVideo'),overlay=$('handOverlay');
  const ctx=overlay.getContext('2d');
  let session=0,stream=null,model=null,raf=0,lastTime=-1,lastInference=0,candidate=0,candidateFrames=0;
  const setStatus=value=>{if(status.textContent!==value)status.textContent=value};
  function ui(enabled){
   control.enabled=enabled;button.classList.toggle('active',enabled);
   button.setAttribute('aria-pressed',String(enabled));button.textContent=enabled?'Выключить Hand Tracking':'Включить Hand Tracking';
   help.classList.toggle('hidden',!enabled);onChange();
  }
  function stop(message='Камера выключена'){
   ++session;cancelAnimationFrame(raf);raf=0;
   if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}
   video.pause();video.srcObject=null;
   if(model){try{model.close()}catch{}model=null;}
   control.sign=0;control.lastSeen=0;candidate=0;candidateFrames=0;lastTime=-1;lastInference=0;
   preview.classList.add('hidden');ctx?.clearRect(0,0,overlay.width,overlay.height);ui(false);setStatus(message);
  }
  function draw(p,sign){
   if(!ctx)return;
   const w=video.videoWidth||640,h=video.videoHeight||480;
   if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h;}
   ctx.clearRect(0,0,w,h);
   if(!p)return;
   ctx.lineWidth=2;ctx.strokeStyle=sign===1?'#bdffb3':sign===-1?'#ff9876':'#ffffffa0';ctx.lineCap='round';
   ctx.beginPath();for(const [a,b] of edges){ctx.moveTo(p[a].x*w,p[a].y*h);ctx.lineTo(p[b].x*w,p[b].y*h);}ctx.stroke();
   ctx.fillStyle=ctx.strokeStyle;for(const point of p){ctx.beginPath();ctx.arc(point.x*w,point.y*h,3,0,Math.PI*2);ctx.fill();}
  }
  function tick(now,ticket){
   if(ticket!==session||!model||!control.enabled)return;
   try{
    if(video.readyState>=2&&video.currentTime!==lastTime&&now-lastInference>=66){
     lastInference=now;lastTime=video.currentTime;
     const result=model.detectForVideo(video,now),p=result.landmarks?.[0];
     if(p&&p.length===21){
      const hit=classify(p,video.videoWidth/Math.max(1,video.videoHeight),control.sign);
      if(candidate===hit.sign)candidateFrames++;else{candidate=hit.sign;candidateFrames=1;}
      // Require two samples before applying or switching the force; neutral is immediate.
      const oldSign=control.sign;
      if(hit.sign===0||candidateFrames>=2)control.sign=hit.sign;
      else if(control.sign!==hit.sign)control.sign=0;
      const x=Math.max(0,Math.min(1,1-hit.x)),y=Math.max(0,Math.min(1,hit.y));
      if(!control.lastSeen||oldSign!==control.sign){control.x=x;control.y=y;}else{control.x+=(x-control.x)*.55;control.y+=(y-control.y)*.55;}
      control.lastSeen=now;
      draw(p,control.sign);setStatus(control.sign===1?'Притяжение':control.sign===-1?'Отталкивание':'Рука найдена · покажи жест');
     }else{
      control.sign=0;control.lastSeen=0;candidate=0;candidateFrames=0;
      draw(null,0);setStatus('Покажи руку в кадре');
     }
    }
   }catch(e){console.warn('Hand tracking stopped',e);stop('Распознавание остановлено. Попробуй включить камеру снова.');return;}
   raf=requestAnimationFrame(t=>tick(t,ticket));
  }
  async function start(){
   if(control.enabled){stop();return;}
   if(!navigator.mediaDevices?.getUserMedia){setStatus('Камера недоступна. Открой страницу отдельно через HTTPS.');return;}
   const ticket=++session;ui(true);setStatus('Разреши доступ к камере…');
   try{
    const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:24,max:30}}});
    if(ticket!==session){media.getTracks().forEach(t=>t.stop());return;}
    stream=media;video.srcObject=media;preview.classList.remove('hidden');
    stream.getVideoTracks().forEach(t=>t.addEventListener('ended',()=>{if(ticket===session)stop('Доступ к камере прекращён');},{once:true}));
    await video.play();if(ticket!==session)return;
    setStatus('Загрузка модели распознавания…');
    const {HandLandmarker,FilesetResolver}=await import(SDK+'/vision_bundle.mjs');
    if(ticket!==session)return;
    const fileset=await FilesetResolver.forVisionTasks(SDK+'/wasm');
    if(ticket!==session)return;
    const detector=await HandLandmarker.createFromOptions(fileset,{
     baseOptions:{modelAssetPath:MODEL,delegate:'CPU'},runningMode:'VIDEO',numHands:1,
     minHandDetectionConfidence:.55,minHandPresenceConfidence:.5,minTrackingConfidence:.5
    });
    if(ticket!==session){detector.close();return;}
    model=detector;setStatus('Покажи руку в кадре');
    raf=requestAnimationFrame(t=>tick(t,ticket));
   }catch(e){
    if(ticket!==session)return;
    console.warn('Hand tracking unavailable',e);
    let message='Не удалось загрузить модель. Проверь интернет и попробуй снова.';
    if(e.name==='NotAllowedError'||e.name==='SecurityError')message='Нет доступа к камере. Разреши её в браузере или открой страницу отдельно.';
    else if(e.name==='NotFoundError')message='Веб-камера не найдена.';
    else if(e.name==='NotReadableError')message='Камера занята другим приложением.';
    stop(message);
   }
  }
  button.addEventListener('click',start);
  window.addEventListener('pagehide',()=>stop());
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&control.enabled)stop('Камера выключена при смене вкладки');});
 }
 window.setupHandTracking=setup;
 // Pure gesture classifier also available for diagnostics.
 window.classifyHandGesture=classify;
})();
