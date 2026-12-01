package com.mojtababrz.cartoptimizer;

import android.app.ActivityManager;
import android.content.Context;
import org.json.JSONObject;

/** Available RAM, not installed RAM, limits concurrent renderer work. */
final class SearchBudget {
    static int workerLimit(long mb,int cpu,boolean lowMemory) {
        return lowMemory?1:(int)Math.min(30,Math.min(Math.max(1,cpu)*2L,Math.max(1,(mb-1024)/512)));
    }
    static JSONObject read(Context context) {
        ActivityManager manager=(ActivityManager)context.getSystemService(Context.ACTIVITY_SERVICE);
        ActivityManager.MemoryInfo memory=new ActivityManager.MemoryInfo();manager.getMemoryInfo(memory);
        long mb=memory.availMem/1048576;int cpu=Runtime.getRuntime().availableProcessors();
        // Reserve RAM for the planner, retailer tab, Android and renderer spikes.
        // Keep the hardware-adaptive ceiling; the solver/cart budget is independent.
        int workers=workerLimit(mb,cpu,manager.isLowRamDevice()||memory.lowMemory);
        int solver=manager.isLowRamDevice()||memory.lowMemory?1:cpu>=12&&mb>=4096?4:cpu>=8&&mb>=2048?3:cpu>=4&&mb>=1024?2:1;
        JSONObject result=new JSONObject();try{result.put("workers",workers).put("base_carts",3).put("max_carts",3+solver-1).put("state_limit",20000*solver).put("solve_ms",200*solver);}catch(Exception ignored){}
        return result;
    }
}
