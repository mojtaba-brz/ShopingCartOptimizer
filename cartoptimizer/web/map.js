/* Shared slippy map. Reuse visible OSM tiles, pan and pinch continuously.
 * Address validation remains the responsibility of the retailer adapter. */
(function(root){
 'use strict';
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function project(lat,lon,z){const n=256*2**z,r=clamp(lat,-85,85)*Math.PI/180;return {x:(lon+180)/360*n,y:(1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*n};}
 function unproject(x,y,z){const n=256*2**z;return {latitude:clamp(Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI,-85,85),longitude:((x/n*360)%360+360)%360-180};}
 function mount(element,point,onChange){
  const valid=Number.isFinite(point?.latitude)&&Number.isFinite(point?.longitude)&&Math.abs(point.latitude)<=90&&Math.abs(point.longitude)<=180;
  let latitude=valid?clamp(point.latitude,-85,85):35.6892,longitude=valid?point.longitude:51.389,z=14,closed=false,frame=0,lastPoint='';
  const pointers=new Map(),visible=new Map();
  element.classList.add('app-map');element.setAttribute('role','application');element.setAttribute('aria-label','نقشهٔ انتخاب موقعیت');element.tabIndex=0;
  const tiles=document.createElement('div');tiles.className='map-tiles';const marker=document.createElement('span');marker.className='map-marker';marker.textContent='📍';const controls=document.createElement('div');controls.className='map-controls';
  const status=document.createElement('p');status.className='map-status';status.textContent='نقشه را جابه‌جا کنید؛ نشانگر وسط، موقعیت انتخابی است.';
  const credit=document.createElement('a');credit.className='map-credit';credit.textContent='© OpenStreetMap contributors';credit.href='https://www.openstreetmap.org/copyright';credit.target='_blank';credit.rel='noopener';
  function schedule(){if(!closed&&!frame)frame=requestAnimationFrame(()=>{frame=0;paint();});}
  function dimensions(){return {w:element.clientWidth,h:element.clientHeight};}
  function changeView(before,after,zoom){
   const {w,h}=dimensions(),p=project(latitude,longitude,z),nextZ=clamp(zoom,5,18),ratio=2**(nextZ-z);
   const next=unproject((p.x+before.x-w/2)*ratio-after.x+w/2,(p.y+before.y-h/2)*ratio-after.y+h/2,nextZ);
   latitude=next.latitude;longitude=next.longitude;z=nextZ;schedule();
  }
  function zoomBy(delta){const {w,h}=dimensions(),center={x:w/2,y:h/2};changeView(center,center,z+delta);}
  for(const [label,delta] of [['بزرگ‌نمایی',1],['کوچک‌نمایی',-1]]){const b=document.createElement('button');b.type='button';b.textContent=delta>0?'+':'−';b.setAttribute('aria-label',label);b.onclick=()=>zoomBy(delta);controls.appendChild(b);}
  element.textContent='';element.append(tiles,marker,controls,status,credit);
  function paint(){
   if(closed)return;const {w,h}=dimensions();if(!w||!h)return;
   const level=Math.floor(z),scale=2**(z-level),size=256*scale,center=project(latitude,longitude,z),left=center.x-w/2,top=center.y-h/2,n=2**level,keep=new Set();
   for(let x=Math.floor(left/size);x<=Math.floor((left+w-1)/size);x++)for(let y=Math.floor(top/size);y<=Math.floor((top+h-1)/size);y++){
    if(y<0||y>=n)continue;const key=level+'/'+x+'/'+y;keep.add(key);let img=visible.get(key);
    if(!img){img=document.createElement('img');img.alt='';img.draggable=false;img.className='map-tile';img.referrerPolicy='origin';img.onerror=()=>{if(!closed&&visible.get(key)===img)status.textContent='تصاویر نقشه دریافت نشد؛ انتخاب مختصات و جست‌وجوی متنی همچنان در دسترس‌اند.';};img.src='https://tile.openstreetmap.org/'+level+'/'+((x%n+n)%n)+'/'+y+'.png';visible.set(key,img);tiles.appendChild(img);}
    img.style.width=size+'px';img.style.height=size+'px';img.style.transform='translate3d('+(x*size-left)+'px,'+(y*size-top)+'px,0)';
   }
   for(const [key,img] of visible)if(!keep.has(key)){img.remove();visible.delete(key);}
   const key=latitude+'|'+longitude;if(key!==lastPoint){lastPoint=key;onChange?.({latitude,longitude});}
  }
  function local(e){const rect=element.getBoundingClientRect();return {x:e.clientX-rect.left,y:e.clientY-rect.top};}
  function gesture(){const [a,b]=pointers.values();return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}:a?{...a,d:0}:null;}
  function down(e){if(e.target.closest('button,a')||e.pointerType==='mouse'&&e.button!==0||pointers.size>=2)return;e.preventDefault();pointers.set(e.pointerId,local(e));try{element.setPointerCapture(e.pointerId);}catch{}}
  function move(e){if(!pointers.has(e.pointerId))return;const before=gesture();pointers.set(e.pointerId,local(e));const after=gesture();changeView(before,after,z+(before.d&&after.d?Math.log2(after.d/before.d):0));}
  function up(e){if(!pointers.has(e.pointerId))return;move(e);pointers.delete(e.pointerId);}
  function cancel(e){pointers.delete(e.pointerId);}
  function wheel(e){e.preventDefault();const p=local(e);changeView(p,p,z-clamp(e.deltaY*(e.deltaMode===1?0.04:0.002),-1,1));}
  function keydown(e){const keys={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]};if(keys[e.key]){e.preventDefault();const [x,y]=keys[e.key];changeView({x:0,y:0},{x,y},z);}else if(['+','=','-'].includes(e.key)){e.preventDefault();zoomBy(e.key==='-'?-1:1);}}
  const handlers={pointerdown:down,pointermove:move,pointerup:up,pointercancel:cancel,lostpointercapture:cancel,wheel,keydown};
  for(const [type,fn] of Object.entries(handlers))element.addEventListener(type,fn,{passive:false});
  const resize=new ResizeObserver(schedule);resize.observe(element);paint();
  return {point:()=>({latitude,longitude}),zoom:()=>z,close(){if(closed)return;closed=true;cancelAnimationFrame(frame);resize.disconnect();for(const [type,fn] of Object.entries(handlers))element.removeEventListener(type,fn);pointers.clear();visible.clear();element.textContent='';}};
 }
 const api={mount,project,unproject};root.CartwiseMap=api;if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
