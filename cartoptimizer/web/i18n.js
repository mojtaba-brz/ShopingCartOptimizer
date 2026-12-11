/* Offline UI translations. Retailer names, product titles and user inputs stay original. */
(function(){
 'use strict';
 const key='cartwise.language.v1',originals=new WeakMap(),attributes=new WeakMap();let language='fa',catalog=null,phrases=[],scheduled=false;const formatters=new Map();
 try{language=new URLSearchParams(location.search).get('lang')||localStorage.getItem(key)||window.CartwiseAndroid?.savedLanguage?.()||'fa';}catch{}
 const protectedData='[data-no-translate],bdi,[dir=auto],script,style,svg,#live-location,.item-name strong,.offer-title,.product-main h4,.result-item-heading h3,.unresolved h3,#choice-dialog h3,#offer-store,#offer-item,#store-edit,#coupon-store';
 const normalize=s=>String(s).replace(/[\u200c\s]+/g,' ').trim();
 const terminology=s=>normalize(s).replace(/جست\s*و\s*جو/g,'جستجو');
 let canonicalPhrases=new Map();
 function lookup(source){const rows=[catalog.phrases[source],catalog.phrases[normalize(source)],canonicalPhrases.get(terminology(source))];return rows.find(r=>typeof r?.[language]==='string'&&r[language].trim())||null;}
 function digits(s){const latin=['en','ku'].includes(language),target=language==='ckb'?'٠١٢٣٤٥٦٧٨٩':latin?'0123456789':'۰۱۲۳۴۵۶۷۸۹';s=s.replace(/[0-9۰-۹٠-٩]/g,c=>target[(/[0-9]/.test(c)?c:'۰۱۲۳۴۵۶۷۸۹'.includes(c)?'۰۱۲۳۴۵۶۷۸۹'.indexOf(c):'٠١٢٣٤٥٦٧٨٩'.indexOf(c))]);return latin?s.replace(/٬/g,',').replace(/٫/g,'.').replace(/،/g,',').replace(/؛/g,';').replace(/؟/g,'?'):s;}
 function text(source){if(!catalog)return source;const exact=lookup(source);if(language==='fa')return digits((exact?.fa||source).replace(/جست[\u200c ]*و[\u200c ]*جو/g,'جستجو'));if(exact)return digits(exact[language]||source);let result=source;for(const [fa,translated,pattern] of phrases)result=result.replace(pattern,(_,edge)=>edge+translated);return digits(result);}
 function translateNode(node){if(!node.nodeValue?.trim()||node.parentElement?.closest(protectedData))return;let record=originals.get(node);if(!record||record.result!==node.nodeValue)record={source:node.nodeValue};if(record.language===language&&record.result===node.nodeValue)return;const value=text(record.source);record.language=language;record.result=value;originals.set(node,record);if(node.nodeValue!==value)node.nodeValue=value;}
  // Ignore task-row typing: these rows already translate their own labels.
 const observer=new MutationObserver(records=>{
  const relevant=records.some(record=>{
   const el=record.target.nodeType===Node.ELEMENT_NODE?record.target:record.target.parentElement;
   if(el?.closest('[data-no-translate],bdi,script,style,svg'))return false;
   if(record.type==='childList'&&!record.addedNodes.length)return false;
   if(record.type==='childList'&&Array.from(record.addedNodes).every(node=>node.nodeType===Node.ELEMENT_NODE&&node.matches('[data-no-translate],bdi,script,style,svg')))return false;
   return true;
  });
  if(relevant&&!scheduled){scheduled=true;queueMicrotask(()=>{scheduled=false;refresh();});}
 });
 function refresh(){if(!catalog)return;observer.disconnect();const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(walker.nextNode())translateNode(walker.currentNode);for(const el of document.querySelectorAll('[aria-label],[placeholder],[title]')){if(el.closest('[data-no-translate],bdi,svg'))continue;let records=attributes.get(el)||{};for(const attr of ['aria-label','placeholder','title']){const value=el.getAttribute(attr);if(!value)continue;let record=records[attr];if(!record||record.result!==value)record={source:value};if(record.language===language&&record.result===value)continue;record.result=text(record.source);record.language=language;records[attr]=record;if(value!==record.result)el.setAttribute(attr,record.result);}attributes.set(el,records);}observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','placeholder','title']});}
 // The guide uses complete, exact translations rather than the partial UI phrase matcher.
 // Keep original text nodes and the existing details elements so expanded chapters survive a language change.
 const guideOriginals=new WeakMap();
 function refreshGuide(locale){
  const guide=document.getElementById('user-guide');if(!guide)return;
  guide.lang=language;guide.dir=locale.dir;
  const wrapper=guide.firstElementChild;if(wrapper)wrapper.dir=locale.dir;
  const walker=document.createTreeWalker(guide,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){
   const node=walker.currentNode;if(!guideOriginals.has(node))guideOriginals.set(node,node.nodeValue);
   const source=guideOriginals.get(node),key=source.trim();if(!key)continue;
   const translation=language==='fa'?key:(catalog.guide?.[key]?.[language]??key);
   const value=source.replace(key,digits(translation));if(node.nodeValue!==value)node.nodeValue=value;
  }
 }
 function set(value){canonicalPhrases=new Map();for(const [key,translations] of Object.entries(catalog?.phrases||{})){const canonical=terminology(key);canonicalPhrases.set(canonical,{...canonicalPhrases.get(canonical),...translations});}if(!catalog?.locales[value])value='fa';language=value;const locale=catalog?.locales[value]||{dir:'rtl'};document.documentElement.lang=value;document.documentElement.dir=locale.dir;document.documentElement.dataset.language=value;for(const el of document.querySelectorAll('section[dir],dialog[dir]'))el.dir=locale.dir;phrases=language==='fa'?[]:Object.entries(catalog.phrases).filter(([fa,translations])=>translations[value]&&fa!==translations[value]).sort((a,b)=>b[0].length-a[0].length).map(([fa,translations])=>[fa,translations[value],new RegExp('(^|[\\s:؛،·/()—–?!؟])'+fa.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=$|[\\s:؛،·/()—–?!؟])','g')]);try{localStorage.setItem(key,value);window.CartwiseAndroid?.setLanguage?.(value);}catch{}const picker=document.getElementById('app-language');if(picker)picker.value=value;refreshGuide(locale);refresh();document.dispatchEvent(new CustomEvent('cartwise:language',{detail:{language,dir:locale.dir}}));}
 window.CartwiseI18n={text,setLanguage:set,refresh,get language(){return language;},number(value,decimals=3){const locale=catalog?.locales[language]?.number||'fa-IR',key=locale+':'+decimals;if(!formatters.has(key))formatters.set(key,new Intl.NumberFormat(locale,{maximumFractionDigits:decimals}));return formatters.get(key).format(Number(value));}};
 const path=location.pathname.startsWith('/assets/')?'/assets/languages.json':'/languages.json';
 window.CartwiseI18n.ready=fetch(path).then(r=>{if(!r.ok)throw Error('Language files unavailable');return r.json();}).then(data=>{catalog=data;set(language);document.getElementById('app-language')?.addEventListener('change',e=>set(e.target.value));const confirm=window.confirm.bind(window),alert=window.alert.bind(window);window.confirm=message=>confirm(text(String(message)));window.alert=message=>alert(text(String(message)));}).catch(()=>{document.documentElement.lang='fa';document.documentElement.dir='rtl';});
})();
