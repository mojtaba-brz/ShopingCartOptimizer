(function(){
  'use strict';
  const key='cartwise.theme.v1', themes=['simple','modern','traditional','rose','pearl','pastel-blue','pastel-green','turquoise','pomegranate','ancient-iran'];
  function theme(value){if(!themes.includes(value))value='ancient-iran';window.CartwiseAndroid?.setAppearance?.(value);document.documentElement.dataset.theme=value;document.documentElement.classList.toggle('decorative-theme',themes.indexOf(value)>=3);document.dispatchEvent(new Event('cartwise:theme'));for(const input of document.querySelectorAll('[name=theme]'))input.checked=input.value===value;try{localStorage.setItem(key,value);}catch{}}
  let saved='ancient-iran';try{saved=localStorage.getItem(key)||saved;}catch{}theme(saved);
  document.querySelectorAll('[name=theme]').forEach(input=>input.addEventListener('change',()=>theme(input.value)));
  const nightKey='cartwise.night.v1',system=matchMedia('(prefers-color-scheme: dark)'),nightToggle=document.getElementById('night-mode'),followToggle=document.getElementById('follow-system-theme');
  let nightPreference='system';try{const saved=localStorage.getItem(nightKey);if(saved==='true'||saved==='false')nightPreference=saved;}catch{}
  function systemNight(){try{if(window.CartwiseAndroid?.systemNightMode)return window.CartwiseAndroid.systemNightMode();}catch{}return system.matches;}
  function applyNight(){const value=nightPreference==='system'?systemNight():nightPreference==='true';document.documentElement.dataset.colorScheme=value?'dark':'light';nightToggle.checked=value;followToggle.checked=nightPreference==='system';}
  function setNightPreference(value){nightPreference=value==='system'?'system':String(value===true||value==='true');try{if(nightPreference==='system')localStorage.removeItem(nightKey);else localStorage.setItem(nightKey,nightPreference);}catch{}applyNight();try{if(window.CartwiseAndroid?.setNightModePreference)window.CartwiseAndroid.setNightModePreference(nightPreference);else window.CartwiseAndroid?.setNightMode?.(nightToggle.checked);}catch{}}
  function night(value){setNightPreference(!!value);}
  setNightPreference(nightPreference);
  system.addEventListener('change',()=>{if(nightPreference==='system')applyNight();});
  nightToggle.onchange=e=>night(e.target.checked);
  followToggle.onchange=e=>setNightPreference(e.target.checked?'system':nightToggle.checked);
  document.getElementById('clear-private-data')?.addEventListener('click',()=>{
    if(typeof busy!=='undefined'&&busy){message('ابتدا عملیات جاری را متوقف کنید یا منتظر پایان آن بمانید.',true);return;}
    if(window.CartwiseRetailer?.clearPrivateData)window.CartwiseRetailer.clearPrivateData();
    else if(confirm('لیست و تنظیمات روی این مرورگر پاک شوند؟')){localStorage.clear();location.reload();}
  });
  // Normalize keyboard and pasted Persian numerals before number fields reject them.
  const digits=s=>s.replace(/[۰-۹]/g,c=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/٫/g,'.');
  document.addEventListener('beforeinput',e=>{if(e.target.matches('input[type=number]')&&e.data&&digits(e.data)!==e.data){e.preventDefault();const next=(e.target.value||'')+digits(e.data);e.target.value=next;e.target.dispatchEvent(new Event('input',{bubbles:true}));}});
  document.addEventListener('paste',e=>{if(e.target.matches('input[type=number]')){const raw=e.clipboardData?.getData('text')||'';if(digits(raw)!==raw){e.preventDefault();e.target.value=digits(raw);e.target.dispatchEvent(new Event('input',{bubbles:true}));e.target.dispatchEvent(new Event('change',{bubbles:true}));}}});
  window.CartwiseAppearance={setTheme:theme,setNightMode:night,followSystem:()=>setNightPreference('system'),refreshSystemMode:()=>{if(nightPreference==='system')applyNight();}};
})();
