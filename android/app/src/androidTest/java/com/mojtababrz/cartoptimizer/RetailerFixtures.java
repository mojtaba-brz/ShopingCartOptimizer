package com.mojtababrz.cartoptimizer;

import android.net.Uri;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;

/** Offline HTTPS responses, retaining the real URL/lifecycle used by native security checks. */
final class RetailerFixtures {
    static android.webkit.WebView browser(android.app.Activity a){return find(a.findViewById(android.R.id.content));}
    private static android.webkit.WebView find(android.view.View view){
        if(view instanceof android.webkit.WebView)return (android.webkit.WebView)view;
        if(view instanceof android.view.ViewGroup){android.view.ViewGroup group=(android.view.ViewGroup)view;for(int n=0;n<group.getChildCount();n++){android.webkit.WebView result=find(group.getChildAt(n));if(result!=null)return result;}}
        return null;
    }

    static android.content.Intent plannerIntent(){return new android.content.Intent(androidx.test.core.app.ApplicationProvider.getApplicationContext(),MainActivity.class).putExtra("skip_delivery_preflight",true);}
    private static final AtomicInteger sequence=new AtomicInteger();
    static String load(WebView view,String base,String html) {
        String token=String.valueOf(sequence.incrementAndGet());
        String url=Uri.parse(base).buildUpon().appendQueryParameter("_fixture",token).build().toString();
        String clean=html.contains("persist:DKNow")?"":"<script>if(!sessionStorage.getItem('cartwise-fixture-initialized')){localStorage.removeItem('persist:DKNow');sessionStorage.setItem('cartwise-fixture-initialized','1');}</script>";
        byte[] page=("<!doctype html><meta charset='utf-8'>"+clean+"<meta name='cartwise-fixture' content='"+token+"'>"+html).getBytes(StandardCharsets.UTF_8);
        WebViewClient original=view.getWebViewClient();
        // Cancel the real initial request before installing the fixture client.
        // Match the decoded token rather than raw URL spelling (WebView may
        // canonicalise the path/query). Keep the fixture entirely offline.
        RetailerSession.cancelPendingNavigation(view);view.stopLoading();
        configureOffline(view);
        String barrier="about:blank#fixture-"+token;
        view.setWebViewClient(new WebViewClient(){
            private boolean requested,fixtureCommitted;
            private WebResourceResponse response(Uri uri,boolean mainFrame){
                if("about".equals(uri.getScheme())||"data".equals(uri.getScheme()))return null;
                if(mainFrame&&DigikalaActivity.retailer(uri)&&token.equals(uri.getQueryParameter("_fixture")))
                    return htmlResponse(page);
                return emptyResponse();
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r) {
                if(!r.isForMainFrame())original.shouldInterceptRequest(v,r);
                return response(r.getUrl(),r.isForMainFrame());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r) {
                return !r.isForMainFrame()?false:!DigikalaActivity.retailer(r.getUrl())&&!"about".equals(r.getUrl().getScheme());
            }
            @Override public void onPageFinished(WebView v,String u) {
                if(barrier.equals(u)&&!requested){requested=true;v.loadUrl(url);return;}
                if(DigikalaActivity.retailer(Uri.parse(u))&&token.equals(Uri.parse(u).getQueryParameter("_fixture")))fixtureCommitted=true;
                if(fixtureCommitted&&u.equals(v.getUrl()))original.onPageFinished(v,u);
            }
            @Override public void onReceivedError(WebView v,WebResourceRequest r,android.webkit.WebResourceError error){
                if(r.isForMainFrame())android.util.Log.w("CartwiseFixture","Main-frame fixture error "+error.getErrorCode()+": "+error.getDescription()+" route="+r.getUrl().getPath());
            }
        });
        // Wait for a unique blank-document commit so a late callback from the
        // cancelled initial request cannot replace the fixture document.
        view.loadUrl(barrier);
        return token;
    }
    static void configureOffline(WebView view){
        view.getSettings().setBlockNetworkLoads(false);
        view.getSettings().setCacheMode(android.webkit.WebSettings.LOAD_NO_CACHE);
        view.getSettings().setSafeBrowsingEnabled(false); // Instrumentation only; never used by the app.
    }
    static WebResourceResponse htmlResponse(byte[] page){
        return new WebResourceResponse("text/html","UTF-8",200,"OK",
            java.util.Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(page));
    }
    static WebResourceResponse emptyResponse(){
        return new WebResourceResponse("text/plain","UTF-8",404,"Fixture only",
            java.util.Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
    }
}
