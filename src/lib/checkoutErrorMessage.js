export async function checkoutErrorMessage(invokeError, data, fallback) {
  if (data?.error) return data.error;
  const response = invokeError?.context;
  if (typeof response?.json === 'function') {
    const details = await (typeof response.clone === 'function' ? response.clone() : response)
      .json().catch(() => null);
    if (details?.error) return details.error;
  }
  return fallback;
}
