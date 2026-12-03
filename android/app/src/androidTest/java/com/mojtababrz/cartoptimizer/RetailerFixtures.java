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
    // Explicit no-store headers keep synthetic documents out of the shared HTTP cache.
    static WebResourceResponse htmlResponse(byte[] page) {
        java.util.Map<String,String> headers=new java.util.HashMap<>();
        headers.put("Content-Type","text/html; charset=UTF-8");
        headers.put("Cache-Control","no-store");
        return new WebResourceResponse("text/html","UTF-8",200,"OK",headers,new ByteArrayInputStream(page));
    }
    static void reportError(WebResourceRequest request,android.webkit.WebResourceError error) {
        if(request.isForMainFrame())android.util.Log.w("RetailerFixtures","Main frame error "+error.getErrorCode()+": "+error.getDescription());
    }
    static String load(WebView view,String base,String html) {
        String token=String.valueOf(sequence.incrementAndGet());
        String url=Uri.parse(base).buildUpon().appendQueryParameter("_fixture",token).build().toString();
        String clean=html.contains("persist:DKNow")?"":"<script>if(!sessionStorage.getItem('cartwise-fixture-initialized')){localStorage.removeItem('persist:DKNow');sessionStorage.setItem('cartwise-fixture-initialized','1');}</script>";
        byte[] page=("<!doctype html><meta charset='utf-8'>"+clean+"<meta name='cartwise-fixture' content='"+token+"'>"+html).getBytes(StandardCharsets.UTF_8);
        WebViewClient original=view.getWebViewClient();
        RetailerSession.cancelPendingNavigation(view);view.stopLoading();view.getSettings().setBlockNetworkLoads(false);view.getSettings().setCacheMode(android.webkit.WebSettings.LOAD_NO_CACHE);
        view.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r) {
                if(!r.isForMainFrame())original.shouldInterceptRequest(v,r);
                if(r.isForMainFrame() && token.equals(r.getUrl().getQueryParameter("_fixture"))
                    && DigikalaActivity.retailer(r.getUrl()) && Uri.parse(url).getPath().equals(r.getUrl().getPath())) {
                    android.util.Log.i("RetailerFixtures","Serving offline fixture "+token);
                    return htmlResponse(page);
                }
                return new WebResourceResponse("text/plain","UTF-8",404,"Fixture only",null,new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r) {return original.shouldOverrideUrlLoading(v,r);}
            @Override public void onReceivedError(WebView v,WebResourceRequest r,android.webkit.WebResourceError error) {
                reportError(r,error);original.onReceivedError(v,r,error);
            }
            private boolean fixtureCommitted;
            @Override public void onPageFinished(WebView v,String u) {
                if(token.equals(Uri.parse(u).getQueryParameter("_fixture"))&&DigikalaActivity.retailer(Uri.parse(u)))fixtureCommitted=true;
                if(fixtureCommitted&&u.equals(v.getUrl()))original.onPageFinished(v,u);
            }
        });
        // Use an actual intercepted HTTPS navigation. loadDataWithBaseURL
        // does not exercise the same origin/document-start path on all WebViews.
        view.loadUrl(url);return token;
    }
}
