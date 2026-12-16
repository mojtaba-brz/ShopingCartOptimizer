package com.mojtababrz.cartoptimizer;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.ContextThemeWrapper;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

/** OS-deferred, network-constrained price checks; never starts an Activity. */
public final class SmartWatchJobService extends JobService {
    static final int JOB_ID = 7316;
    private static final long MIN_GAP = 60_000L, INTERACTIVE_GAP = 900_000L, DEADLINE = 420_000L;
    static final String EVALUATOR = "https://appassets.androidplatform.net/assets/smart-watch-background.html";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static int interactive;
    private static SmartWatchJobService active;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private JobParameters job;
    private JetSearchPool pool;
    private WebView evaluator;
    private String snapshot, watchId, coordinates, mode, location;
    private long observedAt, evaluationDeadline;
    private JSONArray submitted;
    private final Runnable timeout = () -> finishCheck(false, INTERACTIVE_GAP);

    static void interactiveStart(Context context) {
        interactive++;
        if(active!=null)active.finishCheck(false,INTERACTIVE_GAP);
    }
    static void interactiveStop(Context context) {
        interactive=Math.max(0,interactive-1);
        requestSchedule(context);
    }
    static void requestSchedule(Context context) {
        Context app=context.getApplicationContext();
        MAIN.post(()->schedule(app,MIN_GAP));
    }
    static void clear(Context context) {
        if(active!=null)active.finishCheck(false,MIN_GAP);
        SmartWatchState.clear(context);
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        if(scheduler!=null)scheduler.cancel(JOB_ID);
    }
    static void schedule(Context context,long minimumDelay) {
        if(active!=null)return;
        JobScheduler scheduler=context.getSystemService(JobScheduler.class);
        if(scheduler==null)return;
        long now=System.currentTimeMillis();
        JSONObject watch=SmartWatchState.next(SmartWatchState.read(context),new DeliveryChoice(context),now);
        if(watch==null){scheduler.cancel(JOB_ID);return;}
        long delay=Math.max(minimumDelay,SmartWatchState.dueAt(watch,now)-now);
        if(interactive>0||SearchForegroundService.isActive()||DigikalaActivity.inlineSearchActive())
            delay=Math.max(delay,INTERACTIVE_GAP);
        try{
            scheduler.schedule(new JobInfo.Builder(JOB_ID,new ComponentName(context,SmartWatchJobService.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setRequiresBatteryNotLow(true)
                .setPersisted(true)
                .setMinimumLatency(delay)
                .setBackoffCriteria(INTERACTIVE_GAP,JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                .build());
        }catch(RuntimeException error){android.util.Log.w("SmartWatchJob","Unable to schedule monitoring",error);}
    }

    @Override public boolean onStartJob(JobParameters params) {
        if(active!=null||interactive>0||SearchForegroundService.isActive()||DigikalaActivity.inlineSearchActive()){
            MAIN.post(()->schedule(getApplicationContext(),INTERACTIVE_GAP));return false;
        }
        DeliveryChoice choice=new DeliveryChoice(this);
        snapshot=SmartWatchState.read(this);
        JSONObject watch=SmartWatchState.next(snapshot,choice,System.currentTimeMillis());
        if(watch==null||SmartWatchState.dueAt(watch,System.currentTimeMillis())>System.currentTimeMillis()){
            MAIN.post(()->schedule(getApplicationContext(),MIN_GAP));return false;
        }
        job=params;active=this;watchId=watch.optString("id");coordinates=choice.coordinates();mode=choice.mode();location=choice.location();
        handler.postDelayed(timeout,DEADLINE);
        try {
            submitted=new JSONArray();
            JSONArray rows=watch.getJSONArray("items");
            for(int i=0;i<rows.length();i++)submitted.put(new JSONObject(rows.getJSONObject(i).toString()).put("id","watch-"+i));
            String preference=asset("jet-location.js"),point=asset("jet-delivery-point.js");
            JSONObject saved=new JSONObject().put("location",location).put("coordinates",coordinates);
            String read="("+preference+")('read',"+saved+")";
            String init="(()=>{const result=("+preference+")('restore',"+saved+");const p="+read
                +";if(p.configured&&!p.account_address)("+point+")(p.coordinates);return result;})()";
            JSONObject budget=SearchBudget.read(this);
            budget.put("workers",Math.max(1,Math.min(2,budget.optInt("workers",1))));
            observedAt=System.currentTimeMillis();
            pool=new JetSearchPool(this,null,submitted,coordinates,init,new JetSearchPool.Listener(){
                public void progress(int completed,int products,int stores,int active,String detail){}
                public void complete(JSONArray items,JSONArray quotes,JSONObject resources){
                    pool=null;if(!validContext()){finishCheck(false,MIN_GAP);return;}
                    try{
                        JSONObject result=new JSONObject().put("source","digikala-automatic")
                            .put("location",location).put("coordinates",coordinates).put("shipment_type",mode)
                            .put("captured_at",java.time.Instant.ofEpochMilli(observedAt).toString())
                            .put("requested_items",submitted).put("items",items).put("checkout_quotes",quotes).put("resources",resources);
                        String raw=result.toString();
                        evaluate(raw.length()<=3_000_000?raw:"{}",raw.length()<=3_000_000?"":"incomplete");
                    }catch(Exception e){evaluate("{}","error");}
                }
                public void failed(String error){
                    pool=null;if(!validContext()){finishCheck(false,MIN_GAP);return;}
                    evaluate("{}",error!=null&&error.contains("تأیید انسانی")?"challenge":"error");
                }
            },context->new WebView(new ContextThemeWrapper(context,R.style.AppTheme)),budget,current->Math.min(current,SearchBudget.adaptiveLimit(this,current)));
            pool.setForeground(false);
            pool.start();
        }catch(Exception error){evaluate("{}","error");}
        return true;
    }

    private boolean validContext(){
        if(job==null||active!=this||interactive>0||SearchForegroundService.isActive()||DigikalaActivity.inlineSearchActive()
            ||!snapshot.equals(SmartWatchState.read(this)))return false;
        DeliveryChoice choice=new DeliveryChoice(this);
        return choice.hasConfiguredAddress()&&mode.equals(choice.mode())&&DeliveryChoice.sameCoordinates(coordinates,choice.coordinates());
    }
    private String asset(String name)throws Exception{
        try(java.io.InputStream in=getAssets().open(name);java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){
            byte[] buffer=new byte[8192];int count;while((count=in.read(buffer))!=-1)out.write(buffer,0,count);
            return out.toString("UTF-8");
        }
    }
    private static boolean packaged(Uri uri){
        return "https".equals(uri.getScheme())&&"appassets.androidplatform.net".equals(uri.getHost())
            &&uri.getPort()==-1&&uri.getUserInfo()==null&&uri.getPath()!=null&&uri.getPath().startsWith("/assets/");
    }
    @android.annotation.SuppressLint("SetJavaScriptEnabled")
    static void configureEvaluator(WebView web){
        android.webkit.WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(false);settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);settings.setGeolocationEnabled(false);settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebChromeClient(new android.webkit.WebChromeClient(){
            @Override public void onPermissionRequest(android.webkit.PermissionRequest request){request.deny();}
            @Override public void onGeolocationPermissionsShowPrompt(String origin,android.webkit.GeolocationPermissions.Callback callback){callback.invoke(origin,false,false);}
        });
    }
    static WebViewAssetLoader evaluatorLoader(Context context){
        return new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(context)).build();
    }
    static WebResourceResponse evaluatorResponse(WebViewAssetLoader loader,WebResourceRequest request){
        WebResourceResponse response=packaged(request.getUrl())&&"GET".equals(request.getMethod())?loader.shouldInterceptRequest(request.getUrl()):null;
        return response!=null?response:new WebResourceResponse("text/plain","UTF-8",403,"Blocked",null,new java.io.ByteArrayInputStream(new byte[0]));
    }
    private void evaluate(String result,String failure){
        if(!validContext()){finishCheck(false,MIN_GAP);return;}
        if(evaluator!=null)return;
        try{
            WebView web=new WebView(new ContextThemeWrapper(this,R.style.AppTheme));evaluator=web;
            configureEvaluator(web);
            WebViewAssetLoader loader=evaluatorLoader(this);
            web.setWebViewClient(new WebViewClient(){
                @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                    return evaluatorResponse(loader,request);
                }
                @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return !EVALUATOR.equals(request.getUrl().toString());}
                @Override public void onPageFinished(WebView view,String url){
                    if(view!=evaluator||!EVALUATOR.equals(url)||!validContext())return;
                    awaitEvaluator(result,failure,0);
                }
                @Override public boolean onRenderProcessGone(WebView view,android.webkit.RenderProcessGoneDetail detail){
                    if(view==evaluator){evaluator=null;view.destroy();finishCheck(false,INTERACTIVE_GAP);}return true;
                }
            });
            evaluationDeadline=System.currentTimeMillis()+45_000L;
            web.loadUrl(EVALUATOR);
        }catch(Exception e){finishCheck(false,INTERACTIVE_GAP);}
    }
    private void awaitEvaluator(String result,String failure,int attempts){
        if(evaluator==null||!validContext()||System.currentTimeMillis()>evaluationDeadline){finishCheck(false,INTERACTIVE_GAP);return;}
        evaluator.evaluateJavascript("Boolean(window.CartwiseWatchBackground)",ready->{
            if(evaluator==null||job==null)return;
            if(!"true".equals(ready)){
                if(attempts>=20)finishCheck(false,INTERACTIVE_GAP);
                else handler.postDelayed(()->awaitEvaluator(result,failure,attempts+1),250);
                return;
            }
            String call="window.CartwiseWatchBackground.run("+JSONObject.quote(snapshot)+","+JSONObject.quote(watchId)+","+JSONObject.quote(result)+","+JSONObject.quote(failure)+");true";
            evaluator.evaluateJavascript(call,ignored->handler.postDelayed(this::pollEvaluation,250));
        });
    }
    private void pollEvaluation(){
        if(evaluator==null||!validContext()||System.currentTimeMillis()>evaluationDeadline){finishCheck(false,INTERACTIVE_GAP);return;}
        evaluator.evaluateJavascript("JSON.stringify(window.CartwiseWatchBackground.result)",raw->{
            if(evaluator==null||job==null)return;
            try{
                Object decoded=new JSONTokener(raw).nextValue();
                if(decoded==JSONObject.NULL||"null".equals(decoded)){handler.postDelayed(this::pollEvaluation,250);return;}
                JSONObject result=new JSONObject((String)decoded);
                if(!result.has("snapshot")){finishCheck(false,INTERACTIVE_GAP);return;}
                if(validContext()&&SmartWatchState.compareAndSet(this,snapshot,result.getString("snapshot"))){
                    if(result.optBoolean("alert")&&SmartWatchState.notifications(this))SmartOfferNotifications.post(this);
                    finishCheck(false,MIN_GAP);
                }else finishCheck(false,INTERACTIVE_GAP);
            }catch(Exception error){finishCheck(false,INTERACTIVE_GAP);}
        });
    }
    private void cleanup(){
        handler.removeCallbacksAndMessages(null);
        if(pool!=null){pool.stop();pool=null;}
        if(evaluator!=null){evaluator.destroy();evaluator=null;}
        if(active==this)active=null;
    }
    private void finishCheck(boolean retry,long gap){
        JobParameters params=job;job=null;cleanup();
        if(params!=null)jobFinished(params,retry);
        Context app=getApplicationContext();MAIN.post(()->schedule(app,gap));
    }
    @Override public boolean onStopJob(JobParameters params){
        job=null;cleanup();
        // OS interruption is not a completed observation or an alert.
        return true;
    }
    @Override public void onDestroy(){job=null;cleanup();super.onDestroy();}
}
