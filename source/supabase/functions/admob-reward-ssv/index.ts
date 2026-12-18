import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const AD_UNITS = new Set(["ca-app-pub-3147406245010207/3903796306","ca-app-pub-3147406245010207/6387479095"]);
const REWARD_AMOUNT = 300;
const REWARD_ITEM = "Dash points";
const KEY_URL = "https://www.gstatic.com/admob/reward/verifier-keys.json";
const json = (status:number, body:Record<string,unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type":"application/json", "Cache-Control":"no-store" } });

let keyCache: { expires:number; keys:Map<number,CryptoKey> } | null = null;

function decodeBase64(value:string):Uint8Array {
  const normalized=value.replace(/-/g,"+").replace(/_/g,"/");
  const binary=atob(normalized.padEnd(Math.ceil(normalized.length/4)*4,"="));
  return Uint8Array.from(binary,c=>c.charCodeAt(0));
}
function pemBytes(pem:string):Uint8Array {
  return decodeBase64(pem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g,""));
}
function derEcdsaToRaw(der:Uint8Array):Uint8Array {
  let offset=0;
  if(der[offset++]!==0x30) throw new Error("invalid_signature_der");
  let seqLen=der[offset++];
  if(seqLen&0x80){const n=seqLen&0x7f;seqLen=0;for(let i=0;i<n;i++)seqLen=(seqLen<<8)|der[offset++];}
  if(der[offset++]!==0x02) throw new Error("invalid_signature_r");
  let rLen=der[offset++];let r=der.slice(offset,offset+rLen);offset+=rLen;
  if(der[offset++]!==0x02) throw new Error("invalid_signature_s");
  let sLen=der[offset++];let s=der.slice(offset,offset+sLen);
  while(r.length>32&&r[0]===0)r=r.slice(1);
  while(s.length>32&&s[0]===0)s=s.slice(1);
  if(r.length>32||s.length>32)throw new Error("invalid_signature_size");
  const raw=new Uint8Array(64);raw.set(r,32-r.length);raw.set(s,64-s.length);return raw;
}
async function getKeys():Promise<Map<number,CryptoKey>> {
  if(keyCache&&keyCache.expires>Date.now())return keyCache.keys;
  const response=await fetch(KEY_URL,{headers:{"Accept":"application/json"}});
  if(!response.ok)throw new Error("admob_key_fetch_failed");
  const payload=await response.json();
  if(!Array.isArray(payload.keys))throw new Error("admob_key_payload_invalid");
  const keys=new Map<number,CryptoKey>();
  for(const entry of payload.keys){
    const keyId=Number(entry.keyId);
    const pem=String(entry.pem??entry.publicKey??"");
    if(Number.isInteger(keyId)&&pem.includes("BEGIN PUBLIC KEY")){
      const key=await crypto.subtle.importKey("spki",pemBytes(pem),{name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
      keys.set(keyId,key);
    }
  }
  if(!keys.size)throw new Error("admob_keys_empty");
  keyCache={keys,expires:Date.now()+23*60*60*1000};
  return keys;
}
async function verifyCallback(req:Request):Promise<{params:URLSearchParams;timestamp:number}> {
  const raw=req.url.split("?",2)[1]??"";
  const pairs=raw.split("&");
  if(pairs.length<8||!pairs[pairs.length-2].startsWith("signature=")||!pairs[pairs.length-1].startsWith("key_id="))
    throw new Error("invalid_callback_parameter_order");
  const signedData=raw.slice(0,raw.lastIndexOf("&signature="));
  const params=new URLSearchParams(raw);
  const signature=params.get("signature")??"";
  const keyId=Number(params.get("key_id"));
  const timestampValue=Number(params.get("timestamp"));
  if(!signature||!Number.isInteger(keyId)||!Number.isFinite(timestampValue))throw new Error("callback_parameters_missing");
  // AdMob sends Unix timestamps in milliseconds (including its URL-verification test).
  const timestamp=timestampValue>1_000_000_000_000?Math.floor(timestampValue/1000):timestampValue;
  const nowSeconds=Math.floor(Date.now()/1000);
  if(timestamp>nowSeconds+300||timestamp<nowSeconds-86400)throw new Error("callback_timestamp_out_of_range");
  const keys=await getKeys();
  const key=keys.get(keyId);
  if(!key)throw new Error("admob_key_id_unknown");
  const sig=derEcdsaToRaw(decodeBase64(signature));
  const valid=await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},key,sig,new TextEncoder().encode(signedData));
  if(!valid)throw new Error("invalid_callback_signature");
  return {params,timestamp};
}
Deno.serve(async(req:Request)=>{
  if(req.method!=="GET")return json(405,{error:"method_not_allowed"});
  const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!service)return json(500,{error:"server_configuration_error"});
  try{
    const {params,timestamp}=await verifyCallback(req);
    // AdMob dashboard URL verification uses a signed synthetic callback:
    // ad_unit=1234567890, transaction_id=123456789, no custom_data.
    // Accept Google's generic "Reward" label only for this verified probe.
    if(params.get("ad_unit")==="1234567890" &&
       params.get("transaction_id")==="123456789" &&
       !params.has("custom_data") &&
       params.get("reward_amount")==="300" &&
       ["Reward","Dash points"].includes(params.get("reward_item")??"")) {
      return json(200,{ok:true,verification_test:true,credited:0});
    }
    const adUnit=params.get("ad_unit")??"";
    const sessionId=params.get("custom_data")??"";
    const transactionId=params.get("transaction_id")??"";
    const rewardAmount=Number(params.get("reward_amount"));
    const rewardItem=params.get("reward_item")??"";

    if(!AD_UNITS.has(adUnit)||!/^[0-9a-f-]{36}$/i.test(sessionId)||!transactionId||
       rewardAmount!==REWARD_AMOUNT||rewardItem!==REWARD_ITEM)
      return json(400,{error:"reward_parameters_mismatch"});
    const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await db.rpc("customer_dash_credit_ad_reward",{
      p_session_id:sessionId,
      p_transaction_id:transactionId,
      p_ad_unit_id:adUnit,
      p_reward_amount:rewardAmount,
      p_reward_item:rewardItem,
      p_callback_timestamp:timestamp,
      p_callback_metadata:{
        ad_network:params.get("ad_network"),
        ad_source:params.get("ad_source"),
        ad_unit:adUnit,
        reward_item:rewardItem,
        reward_amount:rewardAmount,
        key_id:Number(params.get("key_id"))
      }
    });
    if(error){
      console.error("AdMob reward credit rejected",error.message);
      return json(409,{error:"reward_not_credited"});
    }
    return json(200,{ok:true,credited:data?.points_credited??0,already_credited:data?.already_credited??false});
  }catch(error){
    console.error("AdMob SSV verification failed",error instanceof Error?error.message:String(error));
    return json(400,{error:"verification_failed"});
  }
});
