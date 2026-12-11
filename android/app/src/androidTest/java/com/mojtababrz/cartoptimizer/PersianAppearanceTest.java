package com.mojtababrz.cartoptimizer;

import android.webkit.WebView;
import android.view.ViewGroup;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class PersianAppearanceTest {
    @Test public void nativeRetailerActionsFollowThemeAndRemainBelowContent()throws Exception{
        android.content.Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();
        android.content.SharedPreferences prefs=c.getSharedPreferences("cartwise-preferences",0);
        String oldTheme=AppAppearance.theme(c);boolean oldNight=AppAppearance.night(c);
        try{
            for(String theme:new String[]{"simple","modern","traditional","rose","pearl","pastel-blue","pastel-green","turquoise","pomegranate","ancient-iran"})for(boolean night:new boolean[]{false,true}){
                prefs.edit().putString("theme",theme).putBoolean("night",night).commit();
                try(ActivityScenario<DigikalaActivity> s=ActivityScenario.launch(new android.content.Intent(c,DigikalaActivity.class).putExtra("account_login",true))){
                    s.onActivity(a->{
                        android.widget.Button back=a.findViewById(R.id.retailer_back),read=a.findViewById(R.id.retailer_read);
                        assertFalse(back.isAllCaps());assertEquals(AppAppearance.accent(a),back.getCurrentTextColor());
                        assertTrue(back.getBackground() instanceof android.graphics.drawable.RippleDrawable);
                        assertTrue(back.getMinimumHeight()>=AppAppearance.dp(a,48));
                        android.view.ViewGroup root=(android.view.ViewGroup)((android.view.ViewGroup)a.findViewById(android.R.id.content)).getChildAt(0);
                        assertTrue("Action footer follows the browser content",root.getChildAt(root.getChildCount()-1)==((android.view.ViewGroup)back.getParent()).getParent());
                        assertTrue(read.getBackground() instanceof android.graphics.drawable.RippleDrawable);
                    });
                }
            }
        }finally{prefs.edit().putString("theme",oldTheme).putBoolean("night",oldNight).commit();}
    }
    private String eval(ActivityScenario<MainActivity> scenario,String js)throws Exception{
        CountDownLatch done=new CountDownLatch(1);AtomicReference<String> result=new AtomicReference<>();
        scenario.onActivity(a->{WebView web=(WebView)((ViewGroup)((ViewGroup)a.findViewById(android.R.id.content)).getChildAt(0)).getChildAt(0);web.evaluateJavascript(js,v->{result.set(v);done.countDown();});});
        assertTrue(done.await(10,TimeUnit.SECONDS));return result.get();
    }
    private void ready(ActivityScenario<MainActivity> scenario)throws Exception{
        for(int i=0;i<100;i++){if("true".equals(eval(scenario,"Boolean(document.documentElement.dataset.uiReady==='true' && window.CartwiseAppearance && window.CartwiseFont && window.CartwiseCheckout && document.getElementById('app-language'))")))return;Thread.sleep(100);}fail("Persian UI unavailable");
    }
    @Test public void nativeTerminologyAliasesAndDiagnosticsResolveAcrossLocales(){
        android.content.Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();
        android.content.SharedPreferences prefs=c.getSharedPreferences("cartwise-preferences",0);
        String old=prefs.getString("language",null);
        try{
            String[][] pairs={{"فروشگاه ها","فروشگاه‌ها"},{"پشتیبان گیری","پشتیبان‌گیری"},{"گزینه ها","گزینه‌ها"}};
            String[] diagnostics={"بودجهٔ زمانی این قلم تمام شد؛ پوشش کامل تأیید نیست.","صفحه در زمان بررسی کالای قابل خواندن نشان نداد.","سقف پیمایش رسید؛ پوشش کامل تأیید نیست.","سقف حافظهٔ این جست‌وجو رسید؛ نتایج ممکن است کامل نباشند.","سقف بررسی فروشگاه‌ها رسید.","خواندن بخشی از صفحه کامل نشد.","صفحهٔ فروشگاه در مهلت بررسی پاسخ نداد.","پردازش مرورگر متوقف شد؛ جست‌وجو را دوباره شروع کنید.","بارگیری موتور جست‌وجو در مرورگر کامل نشد."};
            for(String locale:new String[]{"en","ckb","ku","az-Arab"}){
                prefs.edit().putString("language",locale).commit();
                for(String[] pair:pairs){
                    String expected=AppLanguage.text(c,pair[1]);
                    assertNotEquals(pair[1],expected);
                    assertEquals(expected,AppLanguage.text(c,pair[0]));
                    assertEquals(expected,AppLanguage.text(c,pair[0].replace(" ","  ")));
                }
                for(String diagnostic:diagnostics)assertNotEquals(diagnostic,AppLanguage.text(c,diagnostic));
            }
        }finally{if(old==null)prefs.edit().remove("language").commit();else prefs.edit().putString("language",old).commit();}
    }
    @Test public void ancientIranIsDefaultWhenNoThemeIsStored(){android.content.Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();android.content.SharedPreferences prefs=c.getSharedPreferences("cartwise-preferences",0);String old=prefs.getString("theme",null);try{prefs.edit().remove("theme").commit();assertEquals("ancient-iran",AppAppearance.theme(c));prefs.edit().putString("theme","simple").commit();assertEquals("simple",AppAppearance.theme(c));}finally{if(old==null)prefs.edit().remove("theme").commit();else prefs.edit().putString("theme",old).commit();}}
    @Test public void ancientIranPaletteAndAutoFontFollowLanguage()throws Exception{
        android.content.Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();
        android.content.SharedPreferences prefs=c.getSharedPreferences("cartwise-preferences",0);
        String oldTheme=AppAppearance.theme(c),oldLanguage=AppLanguage.get(c),oldFont=AppAppearance.font(c);boolean oldNight=AppAppearance.night(c);
        try{
            prefs.edit().putString("theme","ancient-iran").putString("font","auto").putString("language","fa").putBoolean("night",false).commit();
            assertEquals(android.graphics.Color.parseColor("#593479"),AppAppearance.accent(c));
            assertEquals(R.style.AppFontParastoo,AppAppearance.fontStyle(c));
            prefs.edit().putBoolean("night",true).putString("language","en").commit();
            assertEquals(android.graphics.Color.parseColor("#EBCB82"),AppAppearance.accent(c));
            assertEquals(R.style.AppFontSerif,AppAppearance.fontStyle(c));
            String[] themes={"ancient-iran","simple","modern","traditional","rose","pearl","pastel-blue","pastel-green","turquoise","pomegranate"};
            int[] rtlStyles={R.style.AppFontParastoo,R.style.AppFontVazirmatn,R.style.AppFontEstedad,R.style.AppFontParastoo,R.style.AppFontShabnam,R.style.AppFontParastoo,R.style.AppFontSahel,R.style.AppFontSamim,R.style.AppFontEstedad,R.style.AppFontVazirmatn};
            int[] latinStyles={R.style.AppFontSerif,R.style.AppFontSystem,R.style.AppFontSystem,R.style.AppFontSerif,R.style.AppFontSystem,R.style.AppFontSerif,R.style.AppFontSystem,R.style.AppFontSystem,R.style.AppFontSystem,R.style.AppFontSystem};
            for(int i=0;i<themes.length;i++){
                for(String locale:new String[]{"fa","ckb","az-Arab","en","ku"}){
                    prefs.edit().putString("theme",themes[i]).putString("language",locale).commit();
                    assertEquals(themes[i]+"/"+locale,("en".equals(locale)||"ku".equals(locale))?latinStyles[i]:rtlStyles[i],AppAppearance.fontStyle(c));
                }
            }
            prefs.edit().putString("font","sahel").commit();
            assertEquals(R.style.AppFontSahel,AppAppearance.fontStyle(c));
        }finally{prefs.edit().putString("theme",oldTheme).putString("language",oldLanguage).putString("font",oldFont).putBoolean("night",oldNight).commit();}
    }
    @Test public void fontSelectionPersistsAcrossRecreation()throws Exception{
        try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())){
            ready(scenario);
            try{
                assertEquals("true",eval(scenario,"Boolean(window.CartwiseFont && document.getElementById('app-font'))"));
                for(String font:new String[]{"vazirmatn","amiri","inter","system","auto","amiri"}){
                    assertEquals("true",eval(scenario,"CartwiseFont.setFont('"+font+"');document.documentElement.dataset.font==='"+font+"' && document.getElementById('app-font').value==='"+font+"'"));
                    assertEquals("\""+font+"\"",eval(scenario,"CartwiseAndroid.savedFont()"));
                }
                eval(scenario,"CartwiseAppearance.setTheme('modern');CartwiseAppearance.setNightMode(true);true");
                scenario.recreate();ready(scenario);
                assertEquals("true",eval(scenario,"document.documentElement.dataset.font==='amiri' && getComputedStyle(document.body).fontFamily.startsWith('Amiri') && document.documentElement.dataset.theme==='modern' && document.documentElement.scrollWidth<=innerWidth"));
                scenario.onActivity(a->assertEquals(R.style.AppFontAmiri,AppAppearance.fontStyle(a)));
            }finally{eval(scenario,"CartwiseFont.setFont('auto');CartwiseAppearance.setTheme('simple');CartwiseAppearance.setNightMode(false);true");}
        }
    }
    private void rendered(ActivityScenario<MainActivity> scenario)throws Exception{
        CountDownLatch next=new CountDownLatch(1);
        scenario.onActivity(a->{WebView w=(WebView)((ViewGroup)((ViewGroup)a.findViewById(android.R.id.content)).getChildAt(0)).getChildAt(0);
            w.postVisualStateCallback(1,new WebView.VisualStateCallback(){@Override public void onComplete(long request){w.invalidate();next.countDown();}});
        });
        assertTrue("Theme frame was not ready",next.await(20,TimeUnit.SECONDS));Thread.sleep(200);
    }
    private void progress(String value){android.os.Bundle data=new android.os.Bundle();data.putString("stream","Appearance: "+value+"\n");InstrumentationRegistry.getInstrumentation().sendStatus(2,data);}
    @Test public void persianThemesPersistAndDoNotOverflowOnPhone()throws Exception{
        progress("launching");try(ActivityScenario<MainActivity> scenario=ActivityScenario.launch(RetailerFixtures.plannerIntent())){
            progress("launched");
            ready(scenario);progress("ready");assertEquals("true",eval(scenario,"document.documentElement.lang==='fa' && document.documentElement.dir==='rtl' && money(123450)==='۱۲٬۳۴۵'"));
            eval(scenario,"localStorage.clear();CartwiseAppearance.setNightMode(false);state=initialState();state.items=[{id:'milk',name:'شیر کم‌چرب ۱ لیتر',quantity:2},{id:'rice',name:'برنج ایرانی ۱ کیلوگرم',quantity:1}];dirty.clear();save();showTab('list');true");
            for(String theme:new String[]{"simple","modern","traditional","rose","pearl","pastel-blue","pastel-green","turquoise","pomegranate","ancient-iran"}){
                assertEquals("true",eval(scenario,"CartwiseAppearance.setTheme('"+theme+"');document.documentElement.dataset.theme==='"+theme+"' && document.documentElement.scrollWidth<=innerWidth"));
                String green;switch(theme){case "rose":green="#AA426D";break;case "pearl":green="#805B37";break;case "pastel-blue":green="#486E9E";break;case "pastel-green":green="#437354";break;case "turquoise":green="#226F70";break;case "pomegranate":green="#982C49";break;case "ancient-iran":green="#593479";break;default:green=theme.equals("simple")?"#286349":theme.equals("modern")?"#165dce":"#164c78";}
                assertEquals("true",eval(scenario,"getComputedStyle(document.documentElement).getPropertyValue('--green').trim()==='"+green+"'"));
                rendered(scenario);progress(theme+" checked");
                // Android 16 headless emulator image capture can terminate the emulator.
                // Both API levels assert theme/layout/persistence; API 30 supplies store screenshots.
                if(android.os.Build.VERSION.SDK_INT<36){
                android.graphics.Bitmap bitmap=InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();
                assertNotNull(bitmap);AtomicReference<java.io.File> directory=new AtomicReference<>();scenario.onActivity(a->directory.set(new java.io.File(a.getFilesDir(),"store-screenshots")));
                directory.get().mkdirs();try(java.io.FileOutputStream out=new java.io.FileOutputStream(new java.io.File(directory.get(),theme+".png"))){bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG,100,out);}bitmap.recycle();
                }
            }
            for(String theme:new String[]{"rose","pearl","pastel-blue","pastel-green","turquoise","pomegranate","ancient-iran"}){
                assertEquals("true",eval(scenario,"CartwiseAppearance.setTheme('"+theme+"');CartwiseAppearance.setNightMode(true);document.documentElement.classList.contains('decorative-theme') && document.documentElement.scrollWidth<=innerWidth && localStorage.getItem('cartwise.theme.v1')==='"+theme+"'"));
                scenario.onActivity(a->{assertEquals(theme,AppAppearance.theme(a));assertTrue(AppAppearance.night(a));});
            }
            scenario.recreate();ready(scenario);assertEquals("true",eval(scenario,"document.documentElement.dataset.theme==='ancient-iran' && document.documentElement.dataset.colorScheme==='dark' && document.querySelectorAll('.item-row').length===2"));
            eval(scenario,"CartwiseAppearance.setTheme('traditional');true");
            assertEquals("true",eval(scenario,"CartwiseAppearance.setNightMode(true);document.documentElement.dataset.colorScheme==='dark' && document.documentElement.scrollWidth<=innerWidth"));
            scenario.onActivity(a->{assertTrue(AppAppearance.night(a));assertEquals(android.graphics.Color.parseColor("#191b19"),AppAppearance.paper(a));});
            assertEquals("true",eval(scenario,"document.getElementById('my-lists').click();document.getElementById('saved-list-name').value='هفتگی';document.getElementById('save-list-form').requestSubmit();document.getElementById('saved-lists').close();JSON.parse(localStorage.getItem('cartwise.lists.v1'))[0].items.length===2"));
            // Exercise the real WebView/native bridge and saved locale, including both Kurdish scripts.
            for(String language:new String[]{"en","ckb","ku","az-Arab","fa"}){
                eval(scenario,"CartwiseI18n.setLanguage('"+language+"');true");
                for(int i=0;i<50;i++){if(("\""+language+"\"").equals(eval(scenario,"CartwiseAndroid.savedLanguage()")))break;Thread.sleep(100);}
                assertEquals("\""+language+"\"",eval(scenario,"CartwiseAndroid.savedLanguage()"));
                final boolean rtl=!(language.equals("en")||language.equals("ku"));
                scenario.onActivity(a->{assertEquals(language,AppLanguage.get(a));assertEquals(rtl?android.view.View.LAYOUT_DIRECTION_RTL:android.view.View.LAYOUT_DIRECTION_LTR,AppLanguage.direction(a));assertFalse(AppLanguage.text(a,"توقف جست‌وجو").isEmpty());if("fa".equals(language)){assertEquals("انتخاب دوباره کالاها",AppLanguage.text(a,"بازنشانی و بهینه‌سازی"));assertEquals("جستجوی هم‌زمان",AppLanguage.text(a,"صفحهٔ هم‌زمان"));assertEquals("توقف جستجو",AppLanguage.text(a,"توقف جست‌وجو"));}});
                assertEquals("true",eval(scenario,"document.documentElement.dir==='"+(rtl?"rtl":"ltr")+"' && document.documentElement.scrollWidth<=innerWidth"));
            }
            progress("recreating");scenario.recreate();ready(scenario);assertEquals("true",eval(scenario,"document.documentElement.dataset.theme==='traditional' && document.documentElement.dataset.colorScheme==='dark' && document.querySelectorAll('.item-row').length===2 && JSON.parse(localStorage.getItem('cartwise.lists.v1'))[0].items.length===2"));
            eval(scenario,"CartwiseAppearance.setNightMode(false);showTab('settings');true");assertEquals("true",eval(scenario,"!document.getElementById('tab-settings').hidden && document.querySelectorAll('[name=theme]').length===10"));
        }
    }
}
