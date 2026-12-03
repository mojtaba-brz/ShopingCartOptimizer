'use strict';
const p=new URLSearchParams(location.search);
document.documentElement.dataset.theme=['simple','modern','traditional','rose','pearl','pastel-blue','pastel-green','turquoise','pomegranate','ancient-iran'].includes(p.get('theme'))?p.get('theme'):'ancient-iran';
document.documentElement.dataset.colorScheme=p.get('night')==='true'?'dark':'light';
const element=document.getElementById('map'),choose=document.getElementById('choose');
const map=CartwiseMap.mount(element,{latitude:Number(p.get('lat')),longitude:Number(p.get('lon'))});
choose.onclick=()=>{const point=map.point();if(window.CartwiseMapBridge)CartwiseMapBridge.select(String(point.latitude),String(point.longitude));};
// Notify the native container only after the actual viewport has a usable size.
function ready(){if(element.clientWidth>0&&element.clientHeight>0&&choose.getBoundingClientRect().height>0){window.CartwiseMapBridge?.mapReady?.();return true;}return false;}
const observer=new ResizeObserver(()=>{if(ready())observer.disconnect();});
if(!ready())observer.observe(element);
