package com.mojtababrz.cartoptimizer;

import android.app.ActivityManager;
import android.content.Context;
import org.json.JSONObject;

/** Available RAM, reserved CPU capacity and measured runtime pressure bound renderer concurrency. */
final class SearchBudget {
    static int cpuCeiling(int cpu){return Math.max(1,Math.min(30,cpu-Math.max(1,cpu/4)));}
    static int workerLimit(long mb,int cpu,boolean lowMemory) {
        return lowMemory?1:(int)Math.min(30,Math.min(cpuCeiling(cpu),Math.max(1,(mb-384)/192)));
    }
    // Available memory after workers start already excludes their allocations.
    // Do not repeatedly charge their startup allowance against the remaining RAM.
    static int pressureLimit(long freeMb,boolean lowMemory){
        return lowMemory||freeMb<256?1:freeMb<384?2:30;
    }
    static int adaptiveLimit(long freeMb,int cpu,boolean lowMemory,int current){
        int ceiling=(int)Math.min(30,cpuCeiling(cpu));
        int pressure=pressureLimit(freeMb,lowMemory);
        if(pressure<current)return pressure;
        if(freeMb>=640&&!lowMemory)return Math.min(ceiling,current+1);
        return Math.min(current,ceiling);
    }
    static int adaptiveLimit(Context context,int current){
        ActivityManager manager=(ActivityManager)context.getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo memory=new ActivityManager.MemoryInfo();manager.getMemoryInfo(memory);
        return adaptiveLimit(memory.availMem/1048576,Runtime.getRuntime().availableProcessors(),memory.lowMemory,current);
    }
    // CPU usage is app-process usage, not inaccessible system-wide /proc/stat.
    // Main-thread delays and thermal status also capture pressure from WebView renderers.
    static int runtimeLimit(int current,double cpuFraction,long worstDelay,int lateSamples,int thermal){
        if(thermal>=android.os.PowerManager.THERMAL_STATUS_SEVERE||worstDelay>=200||lateSamples>=3||cpuFraction>=0.80)return Math.max(1,current/2);
        if(thermal>=android.os.PowerManager.THERMAL_STATUS_MODERATE||worstDelay>=80||lateSamples>=2||cpuFraction>=0.55)return Math.max(1,current-1);
        if(worstDelay>=40||lateSamples>=1||cpuFraction>=0.35)return current;
        return current+1;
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
