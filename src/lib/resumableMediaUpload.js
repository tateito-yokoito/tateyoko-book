import { Upload } from "tus-js-client";

const CHUNK_SIZE = 6 * 1024 * 1024;

export async function resumableUpload({ supabaseClient, file, path, onProgress, bucket, cacheControl = "3600", upsert = false }) {
  const { data: { session }, error: sessionError } = await supabaseClient.auth.getSession();
  if (sessionError || !session?.access_token) throw new Error("ログイン情報を確認できませんでした");

  const supabaseUrl = String(supabaseClient.supabaseUrl || "").replace(/\/$/, "");
  const anonKey = String(supabaseClient.supabaseKey || "");
  if (!supabaseUrl || !anonKey) throw new Error("保存先を確認できませんでした");
  const storageUrl = supabaseUrl.replace(/\.supabase\.co$/i, ".storage.supabase.co");

  return await new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: `${storageUrl}/storage/v1/upload/resumable`,
      headers: {
        apikey: anonKey,
        "x-upsert": String(upsert)
      },
      metadata: {
        bucketName: bucket,
        objectName: path,
        // Safari includes codec parameters (for example
        // "video/mp4; codecs=avc1...,mp4a..."). Storage bucket allow-lists
        // compare the media type itself, so upload the standards-compliant
        // base MIME type while retaining the same MP4/WebM bytes.
        contentType: file.type.split(";")[0].trim() || "application/octet-stream",
        cacheControl
      },
      uploadSize: file.size,
      chunkSize: CHUNK_SIZE,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      removeFingerprintOnSuccess: true,
      fingerprint: () => Promise.resolve(`tateyoko:${bucket}:${path}:${file.size}:${file.type}`),
      onBeforeRequest: async request => {
        const {data:{session:current}}=await supabaseClient.auth.getSession();
        if(!current)throw new Error('再ログインして保存を再開してください。');
        // Set this exactly once per request. XHR appends repeated header
        // values (even with identical casing), producing an invalid JWT.
        request.setHeader('authorization',`Bearer ${current.access_token}`);
      },
      onError: reject,
      onProgress: (uploaded, total) => onProgress?.(total > 0 ? uploaded / total : 0),
      onSuccess: () => resolve(path)
    });

    upload.findPreviousUploads()
      .then((previous) => {
        if (previous.length > 0) upload.resumeFromPreviousUpload(previous[0]);
        upload.start();
      })
      .catch(reject);
  });
}
