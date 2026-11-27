export async function requestApi(path, options) {
  let response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch {
    throw new Error('Could not connect. Check your connection and try again.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const apiError = typeof data?.error === 'string';
    let message = 'The rental service is unavailable. Please try again shortly.';
    if (apiError) message = data.error;
    else if (response.status === 401) message = 'Site access needs to be renewed. Reload this page to continue.';
    else if (response.status === 413) message = 'The photos are too large. Choose smaller photos and try again.';
    throw Object.assign(new Error(message), { status: response.status, apiError });
  }
  return data;
}
