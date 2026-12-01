package com.mojtababrz.cartoptimizer;

import android.os.Handler;
import android.os.Looper;
import android.widget.TextView;

/** Animate actual status changes only, coalescing rapid updates without restarting each poll. */
final class ProgressTyping {
    private final TextView view;
    private final Handler handler=new Handler(Looper.getMainLooper());
    private String current="",pending="";
    private int shown;
    private long interval;
    private boolean running;
    ProgressTyping(TextView view){this.view=view;}
    static long characterInterval(String text){
        String value=text.trim();
        int words=value.isEmpty()?0:value.split("\\s+").length;
        return Math.max(1,Math.round(800.0*words/Math.max(1,text.codePointCount(0,text.length()))));
    }
    void show(String value,boolean newStage){
        if(value==null||value.isEmpty())return;
        if(value.equals(current)){pending="";return;}
        if(newStage||!running){handler.removeCallbacksAndMessages(null);pending="";begin(value);}
        else pending=value;
    }
    private void begin(String value){
        current=value;shown=0;interval=characterInterval(value);running=true;view.setText("");tick.run();
    }
    private final Runnable tick=new Runnable(){@Override public void run(){
        if(shown<current.length()){
            shown=current.offsetByCodePoints(shown,1);view.setText(current.substring(0,shown));
            handler.postDelayed(this,interval);return;
        }
        running=false;
        if(!pending.isEmpty()&&!pending.equals(current)){
            String next=pending;pending="";begin(next);
        }
    }};
    void stop(){handler.removeCallbacksAndMessages(null);running=false;pending="";}
}
