// Administrative sessions can prepare a book but never enter customer order details.
export function builderSteps(client, operatorDraft) {
  const steps = [[0, "表紙"], [2, "紙面"]];
  if (!client?.operator && !operatorDraft && !client?.adminReadOnly) steps.push([3, "注文"]);
  return steps;
}

// Operator URLs expire after 45s. Consume the URL immediately, keeping the
// decoded source local to the mounted editor even when the cover tab closes.
export async function loadOperatorCover(storage, path, signal) {
  const { data, error } = await storage.createSignedUrl(path, 45);
  if (error || !data?.signedUrl) throw new Error("表紙写真を取得できません");
  const response = await fetch(data.signedUrl, { signal, cache: "no-store" });
  if (!response.ok) throw new Error("表紙写真を読み込めません");
  const url = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    return url;
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}
