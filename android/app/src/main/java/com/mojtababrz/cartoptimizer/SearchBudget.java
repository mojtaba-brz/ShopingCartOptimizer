package com.mojtababrz.cartoptimizer;

import android.app.ActivityManager;
import android.content.Context;
import org.json.JSONObject;

/** Available RAM, not installed RAM, limits concurrent renderer work. */
final class SearchBudget {
    static int workerLimit(long mb,int cpu,boolean lowMemory) {
        return lowMemory?1:(int)Math.min(30,Math.min(Math.max(1,cpu)*2L,Math.max(1,(mb-384)/192)));
    }
    // Available memory after workers start already excludes their allocations.
    // Do not repeatedly charge their startup allowance against the remaining RAM.
    static int pressureLimit(long freeMb,boolean lowMemory){
        return lowMemory||freeMb<256?1:freeMb<384?2:30;
    }
    static int adaptiveLimit(long freeMb,int cpu,boolean lowMemory,int current){
        int ceiling=(int)Math.min(30,Math.max(1,cpu)*2L);
        int pressure=pressureLimit(freeMb,lowMemory);
        if(pressure<current)return pressure;
        if(freeMb>=640&&!lowMemory)return Math.min(ceiling,current+1);
        return Math.min(current,ceiling);
    }
    static int adaptiveLimit(Context context,int current){
        ActivityManager manager=(ActivityManager)context.getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo memory=new ActivityManager.MemoryInfo();manager.getMemoryInfo(memory);
        return adaptiveLimit(memory.availMem/1048576,Runtime.getRuntime().availableProcessors(),manager.isLowRamDevice()||memory.lowMemory,current);
    }
    static boolean trimRequiresReduction(int level){
        return level==android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW
            ||level==android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL
            ||level==android.content.ComponentCallbacks2.TRIM_MEMORY_MODERATE
            ||level==android.content.ComponentCallbacks2.TRIM_MEMORY_COMPLETE;
    }
    static JSONObject read(Context context) {
        ActivityManager manager=(ActivityManager)context.getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo memory=new ActivityManager.MemoryInfo();manager.getMemoryInfo(memory);
        long mb=memory.availMem/1048576;int cpu=Runtime.getRuntime().availableProcessors();
        // Reserve 384 MiB of currently available RAM and budget 192 MiB per image-free search WebView.
        // Keep the hardware-adaptive ceiling; the solver/cart budget is independent.
        int workers=workerLimit(mb,cpu,manager.isLowRamDevice()||memory.lowMemory);
        int solver=manager.isLowRamDevice()||memory.lowMemory?1:cpu>=12&&mb>=4096?4:cpu>=8&&mb>=2048?3:cpu>=4&&mb>=1024?2:1;
        JSONObject result=new JSONObject();try{result.put("workers",workers).put("base_carts",3).put("max_carts",3+solver-1).put("state_limit",20000*solver).put("solve_ms",200*solver);}catch(Exception ignored){}
        return result;
    }
}
