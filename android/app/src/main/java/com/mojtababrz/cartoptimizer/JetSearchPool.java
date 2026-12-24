package com.mojtababrz.cartoptimizer;

import android.app.Activity;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.HashSet;
import java.util.Arrays;
import java.io.ByteArrayInputStream;

/** Read-only independent pages. No JS bridge, shared mutable navigation or cart actions. */
final class JetSearchPool {
    interface Listener {void progress(int completed,int products,int stores,int active,String detail);void complete(JSONArray items,JSONArray quotes,JSONObject resources);void failed(String error);default void tasks(JSONArray tasks){}default void pages(int ready,int starting,int limit,int unavailable){}default void estimate(int percent){}default void preview(JSONArray items,JSONArray quotes,JSONObject resources){}}
    interface Factory {WebView create(Activity activity);}
    private final Activity activity;private final ViewGroup parent;private final Listener listener;private final Factory factory;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final ArrayDeque<JSONObject> queue=new ArrayDeque<>();private final ArrayList<Worker> workers=new ArrayList<>();
    private final LinkedHashMap<String,JSONObject> entries=new LinkedHashMap<>();private final LinkedHashMap<String,Integer> pending=new LinkedHashMap<>(),totals=new LinkedHashMap<>();
    private final long searchStartedAt=System.currentTimeMillis();
    private int percent=5,previewProducts,previewStores;private boolean previewDirty=true;private long nextPreview;
    private final JSONArray quotes=new JSONArray();private final HashSet<String> quoteKeys=new HashSet<>();
    private final JSONArray requested;private final LinkedHashMap<String,String> queries=new LinkedHashMap<>();private final LinkedHashMap<String,Integer> weights=new LinkedHashMap<>();private final HashSet<String> scheduledStores=new HashSet<>();private final LinkedHashMap<String,JSONArray> departments=new LinkedHashMap<>();
    private final JSONObject resources;private final java.util.function.IntUnaryOperator availableWorkers;private final String coordinates,init,adapters,script;private JSONObject feeCache;private final JSONArray feeChecks=new JSONArray();
    void useCachedFees(String raw){try{if(raw!=null&&raw.length()<=64000)feeCache=new JSONObject(raw);}catch(Exception ignored){}}private boolean stopped,documentStart,foreground=true;private int active,delayed,healthy,startupFailures,taskRetries,taskTimeouts,taskFailures;private long retryStartupAt;private static final int MAX_STARTUP_FAILURES=3;private String userDetail="آماده‌سازی جست‌وجوی کالاها…";private long nextCheck,growAfter;
    private boolean monitorRuntime;
    private long loadSampleAt,loadCpuAt,lagExpected,worstDelay;
    private int lateSamples;
    private final Runnable lagProbe=this::sampleLag;
    JetSearchPool(Activity activity,ViewGroup parent,JSONArray items,String coordinates,String init,Listener listener) throws Exception {
        this(activity,parent,items,coordinates,init,listener,a->new WebView(a));
    }
    JetSearchPool(Activity activity,ViewGroup parent,JSONArray items,String coordinates,String init,Listener listener,Factory factory) throws Exception {
        this(activity,parent,items,coordinates,init,listener,factory,SearchBudget.read(activity),current->SearchBudget.adaptiveLimit(activity,current));
        monitorRuntime=true;
    }
    JetSearchPool(Activity activity,ViewGroup parent,JSONArray items,String coordinates,String init,Listener listener,Factory factory,JSONObject budget,java.util.function.IntUnaryOperator availableWorkers) throws Exception {
        this.requested=items;this.activity=activity;this.parent=parent;this.listener=listener;this.factory=factory;this.availableWorkers=availableWorkers;this.coordinates=coordinates;this.init=read("retail-types.js")+read("jet-catalog.js")+init;resources=new JSONObject(budget.toString());resources.put("workers",Math.max(1,Math.min(30,resources.optInt("workers",1))));
        StringBuilder b=new StringBuilder("window.CartwiseSearchAdapters={");String[] keys={"reader","preference","checkout","navigation","expand","fees"},files={"jet-dom.js","jet-location.js","digikala-checkout.js","jet-navigation.js","jet-expand.js","jet-fees.js"};
        for(int i=0;i<keys.length;i++){if(i>0)b.append(',');b.append(keys[i]).append(i==2?":()=> (":":(").append(read(files[i])).append(')');}adapters=b.append("};").toString();script=read("auto-planner.js")+read("jet-search-task.js");
        for(int i=0;i<items.length();i++){
            JSONObject item=new JSONObject(items.getJSONObject(i).toString());String id=item.getString("id"),query=item.optString("query",item.getString("name")),queryKey=taskQueryKey(item);
            if(queries.containsKey(queryKey)){String key=queries.get(queryKey);weights.put(key,weights.get(key)+1);departments.get(key).put(item.optString("department","supermarket"));continue;}queries.put(queryKey,id);weights.put(id,1);departments.put(id,new JSONArray().put(item.optString("department","supermarket")));
            entries.put(id,new JSONObject().put("id",id).put("products",new JSONArray()).put("error",JSONObject.NULL).put("searched_departments",departments.get(id)));pending.put(id,1);totals.put(id,1);
            item.put("kind","global").put("query",query).put("url","https://www.digikalajet.com/search/v2/result?q="+Uri.encode(query));queue.add(item);
        }
    }
    static String queryKey(String query){return java.text.Normalizer.normalize(query==null?"":query,java.text.Normalizer.Form.NFKC).replace('ي','ی').replace('ى','ی').replace('ك','ک').replaceAll("[\\u200c\\s]+"," ").trim().toLowerCase(java.util.Locale.ROOT);}
    private static String taskQueryKey(JSONObject item)throws org.json.JSONException{return queryKey(item.optString("query",item.getString("name")))+"\n"+("exhaustive".equals(item.optString("search_mode"))?"exhaustive":"adaptive");}
    private String read(String name)throws Exception{try(java.io.InputStream in=activity.getAssets().open(name)){java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();byte[] bytes=new byte[4096];int n;while((n=in.read(bytes))!=-1)out.write(bytes,0,n);return out.toString("UTF-8");}}
    void start(){
        if(stopped)return;
        documentStart=WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        // Warm several independent pages on capable phones, retaining the
        // adaptive memory/CPU/thermal limits. Test fixtures use their budget.
        setLimit(Math.min(monitorRuntime?4:2,workerLimit()));
        ensureWorkers();if(stopped)return;report(userDetail);
        long now=android.os.SystemClock.uptimeMillis();
        loadSampleAt=now;loadCpuAt=android.os.Process.getElapsedCpuTime();lagExpected=now+250;
        if(monitorRuntime)handler.postDelayed(lagProbe,250);
        nextCheck=now+2000;handler.postDelayed(this::checkResources,2000);
    }
    void stop(){if(stopped)return;stopped=true;handler.removeCallbacksAndMessages(null);for(Worker w:workers)w.close();workers.clear();queue.clear();}
    int workerLimit(){return resources.optInt("workers",1);}
    private void setLimit(int limit){try{resources.put("workers",Math.max(1,Math.min(30,limit)));}catch(Exception ignored){}}
    void setForeground(boolean value){foreground=value;healthy=0;}
    void conserveMemory(){reduceWorkers(1);}
    private void reduceWorkers(int limit){
        if(stopped)return;
        healthy=0;growAfter=android.os.SystemClock.uptimeMillis()+(monitorRuntime?12000:8000);
        if(limit>=workerLimit())return;
        // Drain in-flight work, so lowering concurrency does not discard products.
        setLimit(limit);retireIdle();report("در حال ادامهٔ بررسی کالاهای لیست خرید…");
    }
    private void retireIdle(){
        // Drain busy workers; retire any idle excess, rather than a fixed array suffix.
        for(int i=workers.size()-1;i>=0&&workers.size()>workerLimit();i--){
            Worker w=workers.get(i);if(w.task==null){w.close();workers.remove(i);}
        }
    }
    private void ensureWorkers(){
        int needed=Math.min(workerLimit(),active+queue.size());
        if(startupFailures>=MAX_STARTUP_FAILURES||android.os.SystemClock.uptimeMillis()<retryStartupAt)return;
        while(!stopped&&workers.size()<needed){
            Worker w=null;
            try{w=new Worker();workers.add(w);w.open();}
            catch(RuntimeException e){if(w!=null){w.close();workers.remove(w);}recordStartupFailure("آماده‌سازی صفحهٔ فروشگاه ناموفق بود.");return;}
        }
    }
    private void recordStartupFailure(String error){
        startupFailures++;
        if(startupFailures>=MAX_STARTUP_FAILURES&&workers.isEmpty()){fail(error);return;}
        retryStartupAt=android.os.SystemClock.uptimeMillis()+Math.min(8000,1000L*(1L<<Math.min(startupFailures,3)));
        report("راه‌اندازی یک صفحه کامل نشد؛ سایر صفحات به جست‌وجو ادامه می‌دهند.");
    }
    private boolean hasBacklog(){
        int idle=0;for(Worker w:workers)if(w.task==null)idle++;
        return queue.size()>idle;
    }
    private void sampleLag(){
        if(stopped)return;
        long now=android.os.SystemClock.uptimeMillis(),delay=Math.max(0,now-lagExpected);
        worstDelay=Math.max(worstDelay,delay);if(delay>=40)lateSamples++;
        lagExpected=now+250;handler.postDelayed(lagProbe,250);
    }
    private int measuredLimit(int current,long now){
        long cpu=android.os.Process.getElapsedCpuTime(),wall=Math.max(1,now-loadSampleAt);
        double fraction=Math.max(0,cpu-loadCpuAt)/(double)wall/Math.max(1,Runtime.getRuntime().availableProcessors());
        loadSampleAt=now;loadCpuAt=cpu;
        int thermal=0;
        if(android.os.Build.VERSION.SDK_INT>=29){
            android.os.PowerManager power=(android.os.PowerManager)activity.getSystemService(android.content.Context.POWER_SERVICE);
            if(power!=null)thermal=power.getCurrentThermalStatus();
        }
        int limit=SearchBudget.runtimeLimit(current,fraction,worstDelay,lateSamples,thermal);
        worstDelay=0;lateSamples=0;return limit;
    }
    private void checkResources(){
        if(stopped)return;
        long now=android.os.SystemClock.uptimeMillis();boolean late=now-nextCheck>1500;
        for(Worker w:new ArrayList<>(workers))if(w.task!=null&&taskExpired(w.started,w.lastProgress,now)){w.taskFailed("صفحهٔ فروشگاه در مهلت بررسی پاسخ نداد.",true);if(stopped)return;}
        delayed=late?delayed+1:0;
        int current=workerLimit(),limit=Math.max(1,Math.min(30,availableWorkers.applyAsInt(current)));
        if(monitorRuntime)limit=Math.min(limit,measuredLimit(current,now));
        if(delayed>=2){limit=Math.min(limit,Math.max(1,current/2));delayed=0;healthy=0;growAfter=now+8000;}
        if(limit<current)reduceWorkers(limit);
        else if(foreground&&!late&&now>=growAfter&&limit>current&&hasBacklog()){
            if(++healthy>=(monitorRuntime?3:2)){
                healthy=0;setLimit(current+1);ensureWorkers();if(stopped)return;
                report("در حال آماده‌سازی جست‌وجو در فروشگاه‌های بیشتر…");
            }
        }else healthy=0;
        if(stopped)return;
        // Retry failed warmups even if every surviving page is busy.
        dispatch();if(stopped)return;
        nextCheck=now+2000;handler.postDelayed(this::checkResources,2000);
    }
    // Queue time is not network time. Bound each running attempt using monotonic time.
    static boolean taskExpired(long started,long progress,long now){return now-progress>=75000||now-started>=180000;}
    private void fail(String message){if(stopped)return;stop();listener.failed(message);}
    // A checkpoint is a finished bounded query, not evidence of full retailer inventory.
    // A partial/empty/warned row must never be treated as reusable completed work.
    static boolean checkpointComplete(int outstanding,JSONObject entry){
        JSONArray products=entry.optJSONArray("products");
        return outstanding==0&&!entry.optBoolean("coverage_limited")&&entry.has("error")&&entry.isNull("error")&&products!=null&&products.length()>0;
    }
    private void publishPreview(){
        if(!previewDirty||android.os.SystemClock.uptimeMillis()<nextPreview)return;previewDirty=false;nextPreview=android.os.SystemClock.uptimeMillis()+500;
        try{
            JSONArray all=new JSONArray(),observed=new JSONArray(quotes.toString());
            HashSet<String> quoteSet=new HashSet<>();for(int i=0;i<observed.length();i++)quoteSet.add(observed.getJSONObject(i).toString());
            for(Worker w:workers)if(w.task!=null&&w.preview!=null){JSONArray qs=w.preview.optJSONArray("checkout_quotes");if(qs!=null)for(int i=0;i<qs.length()&&observed.length()<100;i++)if(quoteSet.add(qs.getJSONObject(i).toString()))observed.put(qs.getJSONObject(i));}
            for(int i=0;i<requested.length();i++){
                JSONObject item=requested.getJSONObject(i);String id=queries.get(taskQueryKey(item));
                JSONObject entry=new JSONObject(entries.get(id).toString());
                // Evaluate the merged row BEFORE adding any running worker snapshot.
                entry.put("checkpoint_complete",checkpointComplete(pending.get(id),entry)).put("checkpoint_started_at_ms",searchStartedAt);
                JSONArray rows=entry.getJSONArray("products");
                HashSet<String> seen=new HashSet<>();for(int j=0;j<rows.length();j++)seen.add(identity(rows.getJSONObject(j)));
                for(Worker w:workers)if(w.task!=null&&id.equals(w.task.optString("id"))&&w.preview!=null){
                    JSONArray fresh=w.preview.optJSONArray("products");if(fresh!=null)for(int j=0;j<fresh.length()&&rows.length()<1000;j++)if(seen.add(identity(fresh.getJSONObject(j))))rows.put(fresh.getJSONObject(j));
                }
                all.put(entry.put("id",item.getString("id")));
            }
            previewProducts=0;HashSet<String> stores=new HashSet<>(),counted=new HashSet<>();for(int i=0;i<requested.length();i++){JSONObject item=requested.getJSONObject(i);if(!counted.add(taskQueryKey(item)))continue;JSONArray rows=all.getJSONObject(i).getJSONArray("products");previewProducts+=rows.length();for(int j=0;j<rows.length();j++){String name=rows.getJSONObject(j).optString("store_name");if(!name.isEmpty())stores.add(name);}}previewStores=stores.size();listener.preview(all,observed,new JSONObject(resources.toString()));
        }catch(org.json.JSONException ignored){}
    }
    private void report(String detail){double work=0;
        for(String id:pending.keySet()){
            int n=pending.get(id),total=totals.get(id);double fraction=0;
            for(Worker w:workers)if(w.task!=null&&id.equals(w.task.optString("id")))fraction+=w.fraction;
            work+=weights.get(id)*(n==0?1:total==1?.4*Math.min(1,fraction):.4+.6*(total-1-n+fraction)/(total-1));
        }
        percent=Math.max(percent,Math.min(99,8+(int)(91*work/requested.length())));
        int ready=0;for(Worker w:workers)if(w.ready&&!w.closed)ready++;
        listener.pages(ready,workers.size()-ready,workerLimit(),startupFailures>=MAX_STARTUP_FAILURES?Math.max(0,Math.min(workerLimit(),active+queue.size())-workers.size()):0);
        listener.estimate(percent);publishPreview();userDetail=detail;int completed=0,products=0;HashSet<String> stores=new HashSet<>();for(String id:pending.keySet())if(pending.get(id)==0)completed+=weights.get(id);for(JSONObject e:entries.values()){JSONArray rows=e.optJSONArray("products");products+=rows.length();for(int i=0;i<rows.length();i++){String name=rows.optJSONObject(i).optString("store_name");if(!name.isEmpty())stores.add(name);}}JSONArray tasks=new JSONArray();for(int i=0;i<workers.size();i++){Worker w=workers.get(i);if(w.task!=null)try{tasks.put(new JSONObject().put("id",w.displayId).put("name",w.task.optString("name")).put("store",w.task.optString("store_name")).put("kind",w.task.optString("kind")).put("products",w.products).put("detail",w.detail));}catch(Exception ignored){}}listener.tasks(tasks);listener.progress(completed,Math.max(products,previewProducts),Math.max(stores.size(),previewStores),active,detail);}
    private void dispatch(){if(stopped)return;retireIdle();ensureWorkers();if(stopped)return;for(Worker w:new ArrayList<>(workers))if(active<resources.optInt("workers",1)&&w.ready&&!w.closed&&w.task==null){while(!queue.isEmpty()){JSONObject task=queue.remove();w.run(task);if(stopped)return;break;}}if(queue.isEmpty()&&active==0&&pending.values().stream().allMatch(n->n==0)){JSONArray all=new JSONArray();try{for(int i=0;i<requested.length();i++){JSONObject item=requested.getJSONObject(i);String query=item.optString("query",item.getString("name")),queryKey=taskQueryKey(item);all.put(new JSONObject(entries.get(queries.get(queryKey)).toString()).put("id",item.getString("id")));}}catch(Exception e){fail("نتیجهٔ جست‌وجو کامل نشد.");return;}stop();try{resources.put("fee_checks",feeChecks).put("search_task_retries",taskRetries).put("search_task_timeouts",taskTimeouts).put("search_task_failures",taskFailures);}catch(Exception ignored){}listener.complete(all,quotes,resources);}}
    private void merge(JSONObject task,JSONObject data)throws Exception{merge(task,data,true);}
    private void merge(JSONObject task,JSONObject data,boolean finished)throws Exception{
        JSONObject entry=entries.get(task.getString("id"));JSONArray rows=entry.getJSONArray("products"),fresh=data.optJSONArray("products");
        if(fresh!=null&&fresh.length()>0&&finished&&!task.has("_host_attempt")&&(data.isNull("error")||!data.has("error"))&&task.optString("kind").equals("store")){JSONArray kept=new JSONArray();for(int i=0;i<rows.length();i++)if(!task.optString("store_name").equals(rows.getJSONObject(i).optString("store_name")))kept.put(rows.getJSONObject(i));rows=kept;entry.put("products",rows);}
        HashSet<String> seen=new HashSet<>();for(int i=0;i<rows.length();i++)seen.add(identity(rows.getJSONObject(i)));
        if(fresh!=null)for(int i=0;i<fresh.length();i++)if(seen.add(identity(fresh.getJSONObject(i)))){if(rows.length()<1000)rows.put(fresh.getJSONObject(i));else{entry.put("error","سقف حافظهٔ این جست‌وجو رسید؛ نتایج ممکن است کامل نباشند.");entry.put("coverage_limited",true);}}
        if(finished&&data.optBoolean("retryable"))entry.put("retryable",true);if(data.optBoolean("coverage_limited"))entry.put("coverage_limited",true);if(data.optBoolean("relevance_limited"))entry.put("relevance_limited",true);String warning=data.optString("error","");if(!warning.isEmpty()&&!warning.equals("null"))entry.put("error",entry.isNull("error")?warning:entry.getString("error")+"؛ "+warning);
        JSONArray checks=data.optJSONArray("fee_checks");if(checks!=null)for(int i=0;i<checks.length()&&feeChecks.length()<100;i++)feeChecks.put(checks.optJSONObject(i));
        JSONArray qs=data.optJSONArray("checkout_quotes");if(qs!=null)for(int i=0;i<qs.length()&&quotes.length()<100;i++){JSONObject q=qs.getJSONObject(i);String key=q.optString("store_id")+q.optString("store_name")+q.optString("page_kind")+q.optJSONObject("fields")+q.optJSONArray("unknown_fields");if(quoteKeys.add(key))quotes.put(q);}
        JSONArray next=data.optJSONArray("store_tasks");if(next!=null)for(int i=0;i<next.length();i++){JSONObject child=next.getJSONObject(i);Uri url=Uri.parse(child.optString("url"));if(!DigikalaActivity.retailer(url)||!"/search/shop".equals(url.getPath())||!task.getString("query").equals(url.getQueryParameter("q")))continue;if(!scheduledStores.add(task.getString("id")+"\n"+child.optString("shop_id")))continue;JSONObject copy=new JSONObject(task.toString());copy.remove("_host_attempt");for(java.util.Iterator<String> it=child.keys();it.hasNext();){String key=it.next();copy.put(key,child.get(key));}queue.add(copy);pending.put(task.getString("id"),pending.get(task.getString("id"))+1);totals.put(task.getString("id"),totals.get(task.getString("id"))+1);}
        if(finished)pending.put(task.getString("id"),pending.get(task.getString("id"))-1);previewDirty=true;
    }
    private String identity(JSONObject p){return new JSONArray().put(p.optString("store_type")).put(p.optString("title")).put(p.optString("store_name")).put(p.optString("store_id")).put(p.optString("product_id")).put(p.optLong("regular_price")).put(p.optLong("promo_price")).toString();}
    private long workerSequence;
    private final class Worker {
        final long displayId=++workerSequence;
        final WebView web=factory.create(activity);JSONObject task;boolean ready,loaded,closed,bootstrapped;long started,lastProgress;int activityRevision,products;double fraction;JSONObject preview;int previewVersion;String detail="در حال دریافت";androidx.webkit.ScriptHandler initHandler;
        void close(){if(closed)return;closed=true;/* Destroy also releases document-start scripts. A dead renderer must not receive stopLoading or script commands. */if(web.getParent() instanceof ViewGroup)((ViewGroup)web.getParent()).removeView(web);web.destroy();}
        void open(){
            web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);web.getSettings().setGeolocationEnabled(false);web.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);web.getSettings().setSupportMultipleWindows(false);android.webkit.CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
// Preserve only the factory's diagnostic console callback (used by offline fixtures).
            // Never forward permission requests to a caller-provided Chrome client.
            final android.webkit.WebChromeClient diagnostics=web.getWebChromeClient();
            web.setWebChromeClient(new android.webkit.WebChromeClient(){
                @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage message){
                    return diagnostics!=null?diagnostics.onConsoleMessage(message):super.onConsoleMessage(message);
                }
                @Override public void onPermissionRequest(android.webkit.PermissionRequest request){request.deny();}
                @Override public void onGeolocationPermissionsShowPrompt(String origin,android.webkit.GeolocationPermissions.Callback callback){callback.invoke(origin,false,false);}
            });
            web.getSettings().setLoadsImagesAutomatically(false);web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);web.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            // Keep real layout/scroll dimensions underneath the existing opaque progress layer.
            parent.addView(web,0,new android.widget.FrameLayout.LayoutParams(-1,-1));
            if(documentStart)initHandler=WebViewCompat.addDocumentStartJavaScript(web,init,new HashSet<>(Arrays.asList("https://www.digikalajet.com","https://digikalajet.com")));
            WebViewClient fixture=web.getWebViewClient();web.setWebViewClient(new WebViewClient(){
                @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){WebResourceResponse response=fixture==null?null:fixture.shouldInterceptRequest(v,r);if(response!=null)return response;return null;}
                @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return r.isForMainFrame()&&!DigikalaActivity.retailer(r.getUrl());}
                @Override public void onPageFinished(WebView v,String u){
                    if(stopped||closed||loaded||!DigikalaActivity.retailer(Uri.parse(u)))return;
                    if(!documentStart&&!bootstrapped){bootstrapped=true;v.evaluateJavascript(init,ignored->{if(!stopped&&!closed)v.loadUrl("https://www.digikalajet.com/user/add-address");});return;}
                    if(!"/user/add-address".equals(Uri.parse(u).getPath()))return;
                    loaded=true;
                    initializeWorker(v,0);
                }
                private void initializeWorker(WebView v,int attempt){
                    if(stopped||closed)return;
                    // The early hook may run before storage is available. The production
                    // initializer uses restore, which preserves any registered or invalid
                    // retailer address. Run it again on the loaded HTTPS document.
                    String expected=JSONObject.quote(coordinates);
                    String verify=";(()=>{const p=window.CartwiseSearchAdapters.preference('read',{}),actual=String(p.coordinates||'').split('|').map(Number),expected="+expected+".split('|').map(Number);if(p.invalid_address)return 'invalid';if(p.configured)return actual.length===2&&expected.length===2&&actual.every((n,i)=>Number.isFinite(n)&&Number.isFinite(expected[i])&&Math.abs(n-expected[i])<=1e-7)?'ready':'different';return 'unready';})()";
                    v.evaluateJavascript(init+";"+adapters+verify,result->{
                        if(stopped||closed)return;
                        if("\"invalid\"".equals(result)||"\"different\"".equals(result)){fail("موقعیت سوپرمارکت دیجی‌کالا تغییر کرد؛ جست‌وجو متوقف شد.");return;}
                        if(!"\"ready\"".equals(result)){
                            if(attempt<5){handler.postDelayed(()->initializeWorker(v,attempt+1),400);return;}
                            startupFailed("موقعیت تحویل برای جست‌وجو تأیید نشد؛ نشانی را بررسی کنید.");return;
                        }
                        v.evaluateJavascript(script+";Boolean(window.CartwiseSearchTask)",installed->{
                            if(stopped||closed)return;
                            if(!"true".equals(installed)){startupFailed("بارگیری موتور جست‌وجو در مرورگر کامل نشد.");return;}
                            ready=true;startupFailures=0;retryStartupAt=0;report(userDetail);dispatch();
                        });
                    });
                }
                @Override public boolean onRenderProcessGone(WebView v,android.webkit.RenderProcessGoneDetail d){if(!closed&&!stopped){if(task!=null)taskFailed("پردازش مرورگر متوقف شد؛ بخشی از بررسی کامل نشد.",false);else startupFailed("پردازش مرورگر متوقف شد؛ آماده‌سازی دوباره.");}return true;}
            });
            if(documentStart)web.loadUrl("https://www.digikalajet.com/user/add-address");
            else web.loadDataWithBaseURL("https://www.digikalajet.com/","<!doctype html><html><body></body></html>","text/html","UTF-8",null);
            handler.postDelayed(()->{if(!stopped&&!closed&&!ready)startupFailed("صفحهٔ سوپرمارکت دیجی‌کالا برای جست‌وجو آماده نشد.");},30000);
        }
        void startupFailed(String error){
            if(stopped||closed)return;
            close();workers.remove(this);recordStartupFailure(error);if(!stopped)dispatch();
        }
        void run(JSONObject value){task=value;active++;products=0;fraction=.05;preview=null;previewVersion=0;detail="";started=lastProgress=android.os.SystemClock.uptimeMillis();activityRevision=0;try{JSONObject options=new JSONObject(value.toString()).put("coordinates",coordinates).put("seconds",45).put("departments",departments.get(value.optString("id"))).put("max_stores",0).put("fee_cache",feeCache);web.evaluateJavascript("CartwiseSearchTask.start("+options+")",ignored->{if(!stopped&&!closed)handler.postDelayed(this::poll,350);});}catch(Exception e){taskFailed("شروع جست‌وجو ناموفق بود.",false);}}
        void poll(){if(stopped||closed||task==null)return;if(taskExpired(started,lastProgress,android.os.SystemClock.uptimeMillis())){taskFailed("صفحهٔ فروشگاه در مهلت بررسی پاسخ نداد.",true);return;}web.evaluateJavascript("CartwiseSearchTask.read("+previewVersion+")",raw->{if(stopped||closed||task==null)return;try{JSONObject state=new JSONObject(raw);if(state.has("fatal")){fail(state.getString("fatal"));return;}fraction=Math.min(.99,state.optDouble("fraction",0));JSONObject snapshot=state.optJSONObject("preview");int version=state.optInt("preview_revision");if(snapshot!=null&&version!=previewVersion){preview=snapshot;previewDirty=true;lastProgress=android.os.SystemClock.uptimeMillis();}previewVersion=version;int revision=state.optInt("activity_revision");if(revision!=activityRevision){activityRevision=revision;lastProgress=android.os.SystemClock.uptimeMillis();}int found=state.optInt("products");String phase=state.optString("detail");boolean changed=found!=products||!phase.equals(detail);products=found;detail=phase;report(changed?AppLanguage.text(activity,"در حال بررسی کالا")+" · "+task.getString("name")+" · "+AppLanguage.text(activity,phase)+(found>0?" · "+AppLanguage.number(activity,found)+AppLanguage.text(activity," گزینه پیدا شد"):""):userDetail);if(stopped||closed)return;if(state.optBoolean("done")){JSONObject data=state.getJSONObject("result");if(data.optBoolean("retryable")&&task.optInt("_host_attempt",0)<1){preview=data;taskFailed(data.optString("error","بررسی کامل نشد."),false);return;}merge(task,data);task=null;preview=null;active--;report(userDetail);if(!stopped)dispatch();}else handler.postDelayed(this::poll,350);}catch(Exception e){taskFailed("خواندن نتیجهٔ جست‌وجوی کالاها ناموفق بود.",false);}});}
        // A local failure must not discard other workers or queued merchants.
        void taskFailed(String error,boolean timeout){
            if(stopped||closed||task==null)return;
            JSONObject failedTask=task;boolean retry=failedTask.optInt("_host_attempt",0)<1;
            if(timeout)taskTimeouts++;
            try{
                JSONObject partial=preview==null?new JSONObject():new JSONObject(preview.toString());
                partial.put("error",retry?JSONObject.NULL:error).put("retryable",!retry);
                merge(failedTask,partial,!retry);
                if(retry){failedTask.put("_host_attempt",1);queue.addLast(failedTask);taskRetries++;}else taskFailures++;
            }catch(Exception e){fail("نتیجهٔ جست‌وجو کامل نشد.");return;}
            task=null;preview=null;active--;close();workers.remove(this);previewDirty=true;
            report(retry?"پاسخ یک فروشگاه کامل نشد؛ تلاش دوباره در صف است.":"بررسی یک فروشگاه کامل نشد؛ سایر فروشگاه‌ها بررسی می‌شوند.");
            // Avoid reentrant dispatch when called from run() or the resource watchdog.
            handler.post(()->{if(!stopped)dispatch();});
        }
    }
}
