import { createClient } from "npm:@supabase/supabase-js@2.50.0";
const headers = {
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff",
  "Content-Type":"application/octet-stream"
};
const denied = () => new Response(null,{status:403,headers});
Deno.serve(async req => {
  if(req.method==="OPTIONS") return new Response(null,{headers});
  const authorization=req.headers.get("Authorization");
  if(req.method!=="POST" || !authorization?.startsWith("Bearer ")) return denied();
  try {
    const {pid,recipient,source,id,index,path}=await req.json();
    if(!Number.isSafeInteger(index)||index<0||typeof path!=="string")return denied();
    const url=Deno.env.get("SUPABASE_URL")!;
    const user=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{
      global:{headers:{Authorization:authorization}},auth:{persistSession:false}
    });
    // Re-authorize with the operator's JWT on each click. Never download a caller-selected object.
    const {data,error}=await user.rpc("studio_story_review",{pid,recipient});
    if(error||!Array.isArray(data))return denied();
    const media=data.find(row=>row.id===id&&row.source===source)?.media?.[index];
    if(!media || media.path!==path || !["audio","photos","family-free-media"].includes(media.bucket)
       || !/^[a-zA-Z0-9_./-]+$/.test(path) || path.split("/").some(part=>!part||part==="."||part===".."))return denied();
    const reader=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
    const file=await reader.storage.from(media.bucket).download(media.path);
    if(file.error||!file.data)return denied();
    return new Response(file.data,{headers});
  } catch {return denied()}
});
