export function sendRequest(url: string): void {
  try {
    void fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
    }).catch(() => {})
  } catch {
    // Ignore blocked or failed requests.
  }
}
