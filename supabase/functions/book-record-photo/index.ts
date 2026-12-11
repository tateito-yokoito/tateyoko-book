import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "X-Media-Type",
  "Cache-Control": "private, no-store",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {status,headers:{...headers,"Content-Type":"application/json"}});
const uuid = (value: unknown): value is string => typeof value==="string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);

serve(async req => {
  if (req.method==="OPTIONS") return new Response(null,{headers});
  if (req.method!=="POST") return json({error:"Method not allowed"},405);
  const authorization=req.headers.get("Authorization");
  const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key || !authorization) return json({error:"Unavailable"},403);
  const auth={persistSession:false,autoRefreshToken:false};
  const viewer=createClient(url,key,{global:{headers:{Authorization:authorization}},auth});
  const admin=createClient(url,key,{auth});
  const body=await req.json().catch(()=>null);
  if (!body) return json({error:"Invalid request"},400);
  try {
    if(body.action==="read" && uuid(body.referenceId)) {
      const {data:path,error}=await viewer.rpc("resolve_book_record_photo",{input_reference:body.referenceId});
      if(error || !path) return json({error:"Not found"},404);
      const {data:file,error:downloadError}=await admin.storage.from("family-record-media").download(path);
      if(downloadError || !file) return json({error:"Not found"},404);
      return new Response(file,{headers:{...headers,"Content-Type":"application/octet-stream","X-Media-Type":file.type || "image/jpeg"}});
    }
    if(body.action==="frozen" && uuid(body.projectId) && typeof body.path==="string") {
      const {data:allowed,error}=await viewer.rpc("resolve_frozen_book_record_photo",{
        input_project:body.projectId,input_path:body.path,
      });
      if(error || allowed!==true) return json({error:"Not found"},404);
      const {data:signed,error:signError}=await admin.storage.from("photos").createSignedUrl(body.path,60);
      if(signError || !signed?.signedUrl) return json({error:"Not found"},404);
      return json({url:signed.signedUrl});
    }
    if (body.action==="prepare" && uuid(body.projectId) && Number.isInteger(body.revision)) {
      const {data:rows,error}=await viewer.rpc("book_record_photos_for_freeze",{
        input_project:body.projectId,input_revision:body.revision,
      });
      if(error) return json({error:"紙面と写真の共有範囲を確認してください。"},403);
      if(rows.some((row:{source_path:string|null})=>!row.source_path)) {
        return json({error:"閲覧できない記録の写真があります。収録内容を確認してください。"},409);
      }
      for(const row of rows) {
        const {data:file,error:downloadError}=await admin.storage.from("family-record-media").download(row.source_path);
        if(downloadError || !file) return json({error:"記録から添えた写真を開けませんでした。"},409);
        const {error:uploadError}=await admin.storage.from("photos").upload(row.frozen_path,file,{
          contentType:file.type || "image/jpeg",upsert:false,
        });
        // An identical reference is immutable; a retry can use the first copy.
        if(uploadError && String(uploadError.statusCode)!=="409" && !/already exists/i.test(uploadError.message)) {
          return json({error:"写真を作品用に固定できませんでした。"},503);
        }
      }
      return json({success:true,photos:rows.length});
    }
    return json({error:"Invalid request"},400);
  } catch {
    return json({error:"写真の処理を完了できませんでした。"},503);
  }
});
