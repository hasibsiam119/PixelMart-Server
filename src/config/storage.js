import { createClient } from "@supabase/supabase-js";

let client;

function getClient() {
  if (client) return client;

  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase storage is not configured");
  }

  // The service role key must stay on the server. Never send it to the client.
  client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export function getBucketName() {
  return process.env.SUPABASE_BUCKET || "product-files";
}

// One-time upload target: the browser uploads the file straight to Supabase
export async function createUploadTarget(key) {
  const { data, error } = await getClient()
    .storage.from(getBucketName())
    .createSignedUploadUrl(key);

  if (error) throw new Error(`Storage error: ${error.message}`);
  return { bucket: getBucketName(), key: data.path, token: data.token };
}

// Short-lived download link (used later for buyers with a paid order)
export async function createDownloadUrl(key, seconds = 300, downloadName) {
  const options = downloadName ? { download: downloadName } : undefined;
  const { data, error } = await getClient()
    .storage.from(getBucketName())
    .createSignedUrl(key, seconds, options);

  if (error) throw new Error(`Storage error: ${error.message}`);
  return data.signedUrl;
}

// Signing fails when the object does not exist, so this doubles as an existence check
export async function fileExists(key) {
  const { error } = await getClient()
    .storage.from(getBucketName())
    .createSignedUrl(key, 10);
  return !error;
}

// Best effort: a failed cleanup must never break the API response
export async function removeFile(key) {
  try {
    await getClient().storage.from(getBucketName()).remove([key]);
  } catch (error) {
    console.error("Failed to remove file:", error.message);
  }
}
