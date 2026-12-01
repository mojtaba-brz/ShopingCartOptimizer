package com.mojtababrz.cartoptimizer;

import android.os.Handler;
import android.os.Looper;
import android.widget.TextView;

/** Animate only the changed suffix of a real task row, at 200 words per minute. */
final class ProgressTyping {
    private final TextView view;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private String current="";
    private int shown;
    private long interval,startedAt;
    private int initialShown;
    ProgressTyping(TextView view){this.view=view;}
    TextView view(){return view;}
    static long characterInterval(String text){
        String value=text.trim();
        int words=value.isEmpty()?0:value.split("\\s+").length;
        return Math.max(1,Math.round(300.0*words/Math.max(1,text.codePointCount(0,text.length()))));
    }
    void show(String value,boolean reset){
        if(value==null||value.equals(current))return;
        handler.removeCallbacksAndMessages(null);
        int keep=0,limit=Math.min(shown,Math.min(current.length(),value.length()));
        if(!reset)while(keep<limit&&current.charAt(keep)==value.charAt(keep))keep++;
        if(keep>0&&Character.isHighSurrogate(value.charAt(keep-1)))keep--;
        current=value;shown=keep;initialShown=value.codePointCount(0,keep);interval=characterInterval(value);startedAt=android.os.SystemClock.uptimeMillis();
        view.setText(value.substring(0,shown));
        tick.run();
    }
    private final Runnable tick=new Runnable(){@Override public void run(){
        if(shown>=current.length())return;
        long elapsed=android.os.SystemClock.uptimeMillis()-startedAt;
        int target=(int)Math.min(current.codePointCount(0,current.length()),initialShown+1+elapsed/interval);
        shown=current.offsetByCodePoints(0,target);view.setText(current.substring(0,shown));
        if(shown<current.length())handler.postAtTime(this,startedAt+(target-initialShown)*interval);
    }};
    void stop(){handler.removeCallbacksAndMessages(null);}
}
