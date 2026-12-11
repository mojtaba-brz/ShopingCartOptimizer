package com.mojtababrz.cartoptimizer;

import org.json.JSONObject;

/** A bounded, canonical item-only exchange format, used on both sides of Android sharing. */
final class SharedShoppingList {
    private SharedShoppingList(){}
    static String canonical(String raw){
            if(raw==null||raw.length()>20000)return null;
            final String payload;
            try{
                JSONObject input=new JSONObject(raw);
                if(input.length()!=2||!"sabadchin-list-1".equals(input.getString("schema")))return null;
                org.json.JSONArray items=input.getJSONArray("items"),clean=new org.json.JSONArray();
                if(items.length()<1||items.length()>15)return null;
                for(int i=0;i<items.length();i++){
                    JSONObject item=items.getJSONObject(i);
                    if(item.length()!=3)return null;
                    Object name=item.get("name"),quantity=item.get("quantity"),department=item.get("department");
                    if(!(name instanceof String)||((String)name).trim().isEmpty()||((String)name).length()>300||!(quantity instanceof Number)||!(department instanceof String))return null;
                    double n=((Number)quantity).doubleValue();
                    if(!Double.isFinite(n)||n!=Math.rint(n)||n<1||n>50||!((String)department).matches("supermarket|pastry|produce|meat_shop|bakery|pet_shop|all_mart"))return null;
                    clean.put(new JSONObject().put("name",name).put("quantity",(int)n).put("department",department));
                }
                payload=new JSONObject().put("schema","sabadchin-list-1").put("items",clean).toString();
            }catch(Exception e){return null;}
        return payload;
    }
}
