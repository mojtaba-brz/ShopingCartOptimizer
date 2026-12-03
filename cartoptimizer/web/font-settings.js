/* Offline font preference shared by desktop, Android and the app-owned map. */
(function(){
 'use strict';
 const key='cartwise.font.v1', choices=['auto','vazirmatn','amiri','inter','system','estedad','sahel','parastoo','shabnam','samim'];
 const picker=document.getElementById('app-font'), root=document.documentElement;
 const valid=value=>choices.includes(value)?value:'auto';
 function apply(value){value=valid(value);root.dataset.font=value;if(picker)picker.value=value;return value;}
 function setFont(value){
  value=apply(value);
  try{localStorage.setItem(key,value);}catch{}
  try{window.CartwiseAndroid?.setFont?.(value);}catch{}
  return value;
 }
 let saved;
 try{saved=localStorage.getItem(key);}catch{}
 if(!saved)try{saved=window.CartwiseAndroid?.savedFont?.();}catch{}
 if(root.classList.contains('map-page'))apply(new URLSearchParams(location.search).get('font')||saved);
 else setFont(saved);
 picker?.addEventListener('change',()=>setFont(picker.value));
 window.addEventListener('storage',event=>{if(event.key===key||event.key===null)apply(event.newValue);});
 window.CartwiseFont={setFont,get font(){return root.dataset.font;}};
})();
