package com.mojtababrz.cartoptimizer;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.CookieManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;

/** User-initiated transfer; one confirmed increment at a time in the official retailer tab. */
public final class CartTransferActivity extends Activity {
    private static final String HOME="https://www.digikalajet.com/";
    private final Handler handler=new Handler(Looper.getMainLooper());
    private WebView shop;
    private TextView status;
    private Button back;
    private JSONArray items, results=new JSONArray();
    private JSONObject delivery;
    private String adapter,account,locationReader,checkout;
    private int index,previous=-1,clicks,stableQuantity=-1;
    private long deadline;
    private boolean active,awaiting,checkingCart,returned,itemFallback;
    private int profileFallback;
    private String phase="preflight",error="";
    private String asset(String name)throws Exception{
        try(java.io.InputStream in=getAssets().open(name)){
            java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();
            byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
            return new String(out.toByteArray(),StandardCharsets.UTF_8);
        }
    }
    private void label(String text){status.setText(AppLanguage.text(this,text));}
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);AppAppearance.apply(this);AppLanguage.apply(this);
        if(android.os.Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::onBackPressed);
        if(saved!=null){setResult(RESULT_CANCELED);finish();return;}
        LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setLayoutDirection(AppLanguage.direction(this));
        status=new TextView(this);status.setPadding(16,12,16,12);root.addView(status);
        back=new Button(this);AppAppearance.button(back,false);back.setText(AppLanguage.text(this,"توقف انتقال"));back.setOnClickListener(v->{if(active)stop("انتقال متوقف شد؛ سبد را بررسی کنید.");else returnResult();});
        shop=RetailerSession.acquire(this);
        root.addView(shop,new LinearLayout.LayoutParams(-1,0,1));root.addView(back);setContentView(root);
        shop.getSettings().setJavaScriptEnabled(true);shop.getSettings().setDomStorageEnabled(true);shop.getSettings().setGeolocationEnabled(false);
        shop.getSettings().setAllowFileAccess(false);shop.getSettings().setAllowContentAccess(false);shop.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        shop.getSettings().setSupportMultipleWindows(false);shop.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptCookie(true);CookieManager.getInstance().setAcceptThirdPartyCookies(shop,false);
        shop.setOnTouchListener((v,e)->active);
        shop.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest req){return req.isForMainFrame()&&!DigikalaActivity.retailer(req.getUrl());}
            @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){RetailerSession.observe(req);return null;}
            @Override public boolean onRenderProcessGone(WebView w,android.webkit.RenderProcessGoneDetail d){RetailerSession.rendererGone(w);shop=null;stop("مرورگر بسته شد؛ تعداد کالاهای حساب را بررسی کنید.");return true;}
            @Override public void onReceivedError(WebView w,WebResourceRequest req,android.webkit.WebResourceError e){if(req.isForMainFrame()&&active)stop("ارتباط با فروشگاه برقرار نشد؛ سبد را بررسی کنید.");}
        });
        try{
            String raw=getIntent().getStringExtra("transfer_data");
            if(raw==null||raw.length()>100000)throw new IllegalArgumentException();
            JSONObject payload=new JSONObject(raw);items=payload.getJSONArray("items");delivery=payload.getJSONObject("delivery");
            DeliveryChoice savedChoice=new DeliveryChoice(this);
            if(!JetAccount.enabled(this)||!savedChoice.matches(delivery.getString("location"),delivery.getString("shipment_type"))||
                !DeliveryChoice.validCoordinates(delivery.getString("coordinates"))||
                !DeliveryChoice.sameCoordinates(savedChoice.coordinates(),delivery.getString("coordinates"))||
                !"on_demand".equals(delivery.getString("shipment_type")))throw new IllegalArgumentException();
            if(items.length()<1||items.length()>100)throw new IllegalArgumentException();
            int total=0;HashSet<String> keys=new HashSet<>();
            for(int i=0;i<items.length();i++){
                JSONObject item=items.getJSONObject(i);String title=item.getString("title"),store=item.getString("store_id"),name=item.getString("store_name"),id=item.optString("product_id");
                Object value=item.get("quantity");int qty=item.getInt("quantity");if(item.optString("search_query").length()>300)throw new IllegalArgumentException();if(!(value instanceof Number)||((Number)value).doubleValue()!=qty)throw new IllegalArgumentException();
                if(title.trim().isEmpty()||title.length()>300||name.trim().isEmpty()||name.length()>160||!store.matches("[A-Za-z0-9_-]{1,200}")||(!id.isEmpty()&&!id.matches("[A-Za-z0-9_-]{1,200}"))||qty<1||qty>750||!keys.add(store+"\n"+title))throw new IllegalArgumentException();
                total+=qty;if(total>750)throw new IllegalArgumentException();
            }
            adapter=asset("jet-cart-transfer.js");account=asset("jet-account.js");locationReader=asset("jet-location.js");checkout=asset("digikala-checkout.js");
            active=true;label("در حال تأیید نشست حساب و نشانی تحویل…");navigate(HOME+"checkout/cart",12000);handler.postDelayed(this::watchdog,1000);
        }catch(Exception e){stop("انتقال آغاز نشد؛ ورود به حساب، نشانی و اطلاعات کالاها را بررسی کنید.");}
    }
    private void navigate(String url,long millis){
        deadline=SystemClock.elapsedRealtime()+millis;
        if(shop==null){stop("مرورگر فروشگاه در دسترس نیست.");return;}
        RetailerSession.cancelPendingNavigation(shop);shop.loadUrl(url);schedule(700);
    }
    private void schedule(long ms){handler.postDelayed(this::step,ms);}
    private void watchdog(){if(!active)return;if(SystemClock.elapsedRealtime()>deadline+1500){if(awaiting)record("uncertain",previous);stop("پاسخ فروشگاه دریافت نشد؛ سبد حساب را بررسی کنید.");return;}handler.postDelayed(this::watchdog,1000);}
    private JSONObject item(){return items.optJSONObject(index);}
    private void step(){
        if(!active||shop==null||isFinishing()||isDestroyed())return;
        if(SystemClock.elapsedRealtime()>=deadline){
            if("preflight".equals(phase)&&profileFallback<2){navigate(HOME+(profileFallback++==0?"profile":"user/profile"),10000);return;}
            if(checkingCart){finishTransfer();return;}
            if("preflight".equals(phase)){stop("ورود یا نشانی حساب تأیید نشد؛ ابتدا حساب را دوباره متصل کنید.");return;}
            if(awaiting){record("uncertain",previous);stop("پاسخ افزایش تعداد نامشخص است؛ برای جلوگیری از افزودن تکراری، انتقال متوقف شد.");return;}
            if(!itemFallback&&previous<0&&!item().optString("search_query").isEmpty()&&!item().optString("search_query").equals(item().optString("title"))){itemFallback=true;searchItem(item().optString("search_query"));return;}
            record("not-found",previous);next();return;
        }
        String url=shop.getUrl();if(url==null||!DigikalaActivity.retailer(Uri.parse(url))){schedule(500);return;}
        String info="("+account+")()",pref="("+locationReader+")('read',{})";
        if(checkingCart){
            shop.evaluateJavascript("(()=>({account:"+info+",address:"+pref+",checkout:"+checkout+"}))()",raw->{
                if(!active)return;
                try{JSONObject data=new JSONObject(raw),q=data.optJSONObject("checkout"),a=data.optJSONObject("address"),acct=data.optJSONObject("account");
                    if(acct!=null&&"login_required".equals(acct.optString("status"))){JetAccount.save(this,"login_required");stop("نشست حساب منقضی شد؛ سبد را پس از ورود بررسی کنید.");return;}
                    if(q!=null&&"cart".equals(q.optString("page_kind"))&&q.optBoolean("items_complete")&&a!=null&&a.optBoolean("configured")&&!a.optBoolean("editing")&&DeliveryChoice.sameCoordinates(a.optString("coordinates"),delivery.optString("coordinates"))){
                        verify(q);finishTransfer();return;
                    }
                }catch(Exception ignored){}
                schedule(600);
            });return;
        }
        String command="preflight".equals(phase)?"preflight":"read";
        String payload="preflight".equals(phase)?"{}":item().toString();
        String js="("+adapter+")("+payload+","+JSONObject.quote(command)+","+previous+","+info+","+pref+","+delivery+")";
        shop.evaluateJavascript(js,raw->{
            if(!active)return;
            try{
                JSONObject answer=new JSONObject(raw);String state=answer.optString("state");
                if("login-required".equals(state)){JetAccount.save(this,"login_required");stop("نشست حساب منقضی شده است؛ دوباره وارد شوید.");return;}
                if("preflight".equals(phase)){
                    if("ready".equals(state)){JetAccount.save(this,"signed_in");phase="items";nextItem();return;}
                    schedule(600);return;
                }
                if("address-unverified".equals(state)||"wrong-origin".equals(state)){stop("نشانی یا صفحهٔ فروشگاه تغییر کرد؛ انتقال متوقف شد.");return;}
                if(!"quantity".equals(state)){
                    if("ambiguous".equals(state)||"quantity-unknown".equals(state)){record(awaiting?"uncertain":state,previous);if(awaiting)stop("تعداد پس از افزودن قابل تأیید نیست.");else next();return;}
                    schedule(500);return;
                }
                int qty=answer.getInt("quantity"),target=item().getInt("quantity");
                if(awaiting){
                    if(qty==previous){schedule(500);return;}
                    if(qty!=previous+1){record("uncertain",qty);stop("تعداد کالا برخلاف انتظار تغییر کرد؛ سبد را بررسی کنید.");return;}
                    awaiting=false;clicks++;previous=qty;stableQuantity=qty;deadline=SystemClock.elapsedRealtime()+12000;
                }
                if(stableQuantity!=qty){stableQuantity=qty;schedule(650);return;}
                if(qty>=target){record(qty==target?"card-confirmed":"excess-existing",qty);next();return;}
                previous=qty;
                String add="("+adapter+")("+item()+",'add',"+qty+","+info+","+pref+","+delivery+")";
                // Mark uncertain before dispatch; never repeat a click without observing +1.
                awaiting=true;deadline=SystemClock.elapsedRealtime()+12000;
                shop.evaluateJavascript(add,reply->{
                    if(!active)return;
                    try{
                        JSONObject x=new JSONObject(reply);String s=x.optString("state");
                        if("clicked".equals(s)){schedule(500);return;}
                        awaiting=false;
                        if("login-required".equals(s)){JetAccount.save(this,"login_required");stop("نشست حساب منقضی شد.");return;}
                        if("address-unverified".equals(s)||"wrong-origin".equals(s)){stop("نشانی فروشگاه تغییر کرد.");return;}
                        record(s,previous);next();
                    }catch(Exception e){record("uncertain",previous);stop("نتیجه افزودن نامشخص است؛ سبد را بررسی کنید.");}
                });
            }catch(Exception e){if(awaiting){record("uncertain",previous);stop("نتیجه افزودن نامشخص است؛ سبد را بررسی کنید.");}else schedule(500);}
        });
    }
    private void nextItem(){
        if(index>=items.length()){checkingCart=true;label("در حال بررسی نهایی سبد حساب…");navigate(HOME+"checkout/cart",15000);return;}
        previous=-1;clicks=0;awaiting=false;stableQuantity=-1;itemFallback=false;
        JSONObject row=item();label("انتقال "+(index+1)+" از "+items.length()+" — "+row.optString("title"));
        searchItem(row.optString("title"));
    }
    private void searchItem(String query){navigate(HOME+"search/shop?q="+Uri.encode(query)+"&shopId="+Uri.encode(item().optString("store_id")),15000);}
    private void next(){index++;nextItem();}
    private void record(String state,int qty){
        try{JSONObject row=item();results.put(new JSONObject().put("title",row.getString("title")).put("store_name",row.getString("store_name")).put("store_id",row.getString("store_id")).put("target",row.getInt("quantity")).put("quantity",qty).put("added",clicks).put("state",state));}catch(Exception ignored){}
    }
    private static String norm(String text){return java.text.Normalizer.normalize(text,java.text.Normalizer.Form.NFKC).replace('ي','ی').replace('ى','ی').replace('ك','ک').replaceAll("[\\s\\u200c]+"," ").trim();}
    private void verify(JSONObject quote){
        JSONArray actual=quote.optJSONArray("cart_items");if(actual==null)return;
        for(int i=0;i<results.length();i++){
            JSONObject row=results.optJSONObject(i);if(!"card-confirmed".equals(row.optString("state")))continue;
            int units=0;boolean ambiguous=false;
            for(int j=0;j<actual.length();j++){
                JSONObject line=actual.optJSONObject(j);if(line==null||!norm(line.optString("title")).equals(norm(row.optString("title"))))continue;
                String sid=line.optString("store_id"),name=line.optString("store_name");
                if(sid.isEmpty()&&name.isEmpty()){ambiguous=true;continue;}
                if(!sid.isEmpty()?sid.equals(row.optString("store_id")):norm(name).equals(norm(row.optString("store_name"))))units+=line.optInt("quantity");
            }
            if(!ambiguous&&units==row.optInt("target"))try{row.put("state","verified");}catch(Exception ignored){}
        }
    }
    private void finishTransfer(){active=false;handler.removeCallbacksAndMessages(null);back.setText(AppLanguage.text(this,"بازگشت به سبدچین"));label("انتقال پایان یافت؛ سبد فروشگاه و مبلغ نهایی را بررسی کنید.");}
    private void stop(String reason){error=reason;active=false;handler.removeCallbacksAndMessages(null);if(back!=null)back.setText(AppLanguage.text(this,"بازگشت به سبدچین"));if(status!=null)label(reason);}
    private void returnResult(){
        if(returned)return;returned=true;
        if(items!=null)for(int i=results.length();i<items.length();i++)try{
            JSONObject row=items.getJSONObject(i);
            results.put(new JSONObject().put("title",row.getString("title")).put("store_name",row.getString("store_name")).put("store_id",row.getString("store_id")).put("target",row.getInt("quantity")).put("quantity",-1).put("added",0).put("state","not-attempted"));
        }catch(Exception ignored){}
        try{JSONObject data=new JSONObject().put("results",results).put("requested",items==null?0:items.length()).put("error",error).put("account_status",JetAccount.status(this));
            setResult(RESULT_OK,new Intent().putExtra("transfer_result",data.toString()));
        }catch(Exception e){setResult(RESULT_CANCELED);}
        finish();
    }
    @Override public void onBackPressed(){if(active){stop("انتقال متوقف شد؛ سبد را بررسی کنید.");returnResult();}else returnResult();}
    @Override protected void onStop(){super.onStop();if(active)stop("انتقال با خروج از صفحه متوقف شد؛ سبد را بررسی کنید.");}
    @Override protected void onDestroy(){active=false;handler.removeCallbacksAndMessages(null);if(shop!=null){shop.setOnTouchListener(null);RetailerSession.release(this,shop);shop=null;}super.onDestroy();}
}
