package com.mojtababrz.cartoptimizer;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/** Explicitly recorded shopping history, isolated from the disposable WebView.
 * Only requested item names/counts/departments and user-entered amounts are stored. */
final class ShoppingHistory {
    private static final String FILE="cartwise-shopping-history", KEY="entries";
    private final SharedPreferences prefs;
    ShoppingHistory(Context context){prefs=context.getApplicationContext().getSharedPreferences(FILE,Context.MODE_PRIVATE);}
    String read(){return prefs.getString(KEY,"");}
    boolean clear(){return prefs.edit().remove(KEY).commit();}
    boolean write(String raw){
        if(raw==null||raw.length()>1000000)return false;
        try{
            JSONArray rows=new JSONArray(raw);
            if(rows.length()>100)return false;
            java.util.HashSet<String> ids=new java.util.HashSet<>();
            for(int j=0;j<rows.length();j++){
                JSONObject row=rows.getJSONObject(j);
                if((row.length()!=4&&row.length()!=5)||!row.has("paid")||(row.length()==5&&!row.has("estimated")))return false;
                if(row.has("estimated")&&row.get("estimated")!=JSONObject.NULL&&!integer(row.get("estimated"),0,100000000000L))return false;
                Object id=row.get("id"),time=row.get("time"),paid=row.get("paid");
                if(!(id instanceof String)||((String)id).isEmpty()||((String)id).length()>100||!ids.add((String)id)||!integer(time,1,Long.MAX_VALUE))return false;
                if(paid!=JSONObject.NULL&&!integer(paid,0,100000000000L))return false;
                JSONArray items=row.getJSONArray("items");
                if(items.length()<1||items.length()>15)return false;
                for(int k=0;k<items.length();k++){
                    JSONObject item=items.getJSONObject(k);
                    if(item.length()!=3)return false;
                    Object name=item.get("name"),department=item.get("department");
                    if(!(name instanceof String)||((String)name).trim().isEmpty()||((String)name).length()>300||!integer(item.get("quantity"),1,50))return false;
                    if(!(department instanceof String)||!((String)department).matches("supermarket|pastry|produce|meat_shop|bakery|pet_shop|all_mart|unknown"))return false;
                }
            }
            return prefs.edit().putString(KEY,rows.toString()).commit();
        }catch(Exception e){return false;}
    }
    private static boolean integer(Object value,long min,long max){
        if(!(value instanceof Number))return false;
        double n=((Number)value).doubleValue();
        return Double.isFinite(n)&&n>=min&&n<=max&&n==Math.rint(n);
    }
}
