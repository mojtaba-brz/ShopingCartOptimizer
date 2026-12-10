package com.mojtababrz.cartoptimizer;

import android.os.Handler;
import android.os.Looper;
import android.widget.TextView;

/** Animate only the changed suffix of a real task row, at 400 words per minute. */
final class ProgressTyping {
    private final TextView view;
    // Keep the real main-looper scheduler in production; permit deterministic
    // animation-clock tests without relying on emulator scheduling latency.
    interface Timeline {
        long now();
        void cancel();
        void postAtTime(Runnable task,long when);
    }
    private final Timeline timeline;
    private static Timeline mainTimeline(){
        Handler handler=new Handler(Looper.getMainLooper());
        return new Timeline(){
            public long now(){return android.os.SystemClock.uptimeMillis();}
            public void cancel(){handler.removeCallbacksAndMessages(null);}
            public void postAtTime(Runnable task,long when){handler.postAtTime(task,when);}
        };
    }
    private String current="";
    private int shown;
    private long interval,startedAt;
    private int initialShown;
    ProgressTyping(TextView view){this(view,mainTimeline());}
    ProgressTyping(TextView view,Timeline timeline){this.view=view;this.timeline=timeline;}
    TextView view(){return view;}
    static long characterInterval(String text){
        String value=text.trim();
        int words=value.isEmpty()?0:value.split("\\s+").length;
        return Math.max(1,Math.round(150.0*words/Math.max(1,text.codePointCount(0,text.length()))));
    }
    void show(String value,boolean reset){
        if(value==null||value.equals(current))return;
        timeline.cancel();
        int keep=0,limit=Math.min(shown,Math.min(current.length(),value.length()));
        if(!reset)while(keep<limit&&current.charAt(keep)==value.charAt(keep))keep++;
        if(keep>0&&Character.isHighSurrogate(value.charAt(keep-1)))keep--;
        current=value;shown=keep;initialShown=value.codePointCount(0,keep);interval=characterInterval(value);
        // Render the first new code point before starting the animation clock.
        // Initial TextView/layout work can be slow; it must not consume frames.
        if(shown<current.length())shown=current.offsetByCodePoints(shown,1);
        view.setText(current.substring(0,shown));
        startedAt=timeline.now();
        if(shown<current.length())timeline.postAtTime(tick,startedAt+interval);
    }
    private final Runnable tick=new Runnable(){@Override public void run(){
        if(shown>=current.length())return;
        long elapsed=timeline.now()-startedAt;
        int target=(int)Math.min(current.codePointCount(0,current.length()),initialShown+1+elapsed/interval);
        shown=current.offsetByCodePoints(0,target);view.setText(current.substring(0,shown));
        if(shown<current.length())timeline.postAtTime(this,startedAt+(target-initialShown)*interval);
    }};
    void stop(){timeline.cancel();}
}
