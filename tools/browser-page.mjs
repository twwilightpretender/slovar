import {setTimeout as delay} from 'node:timers/promises';

// Chromium writes DevToolsActivePort before the initial page is necessarily
// registered. Wait for that target, without retrying any application checks.
export async function pageSocket(port) {
  if (!/^\d+$/.test(port) || Number(port) > 65535) throw Error('Invalid local browser port');
  const signal = AbortSignal.timeout(10000);
  while (!signal.aborted) {
    const list = await fetch('http://127.0.0.1:' + port + '/json/list', {signal,redirect:'error'});
    if (!list.ok) throw Error('Cannot list browser targets (' + list.status + ')');
    const page = (await list.json()).find(t => t.type === 'page' && t.webSocketDebuggerUrl);
    if (page) return new WebSocket(page.webSocketDebuggerUrl);
    await delay(50);
  }
  throw Error('Timed out waiting for the initial Chromium tab');
}
