import { request } from '@/lib/transport';
import { readTurn, StreamInterrupted } from '../model/stream';
import type { SessionSummary, StoredMessage, TurnEvent } from '../model/wire';

const BASE = '/api/v1/assistant/sessions';
export type Transcript = { session: SessionSummary; messages: StoredMessage[] };

export function assistantApi(sessionEpoch: number) {
  async function data<T>(path: string, signal: AbortSignal, method = 'GET', body?: unknown) {
    const response = await request<{ data: T }>(path, {
      authMode: 'required', sessionEpoch, signal, method, body, cache: 'no-store',
    });
    return response.data;
  }
  return {
    list: (signal: AbortSignal) => data<SessionSummary[]>(BASE, signal),
    create: (signal: AbortSignal) => data<SessionSummary>(BASE, signal, 'POST', {}),
    /** The conversation about one job's application; the server reuses it. */
    applyChat: (slug: string, signal: AbortSignal) =>
      data<SessionSummary>(`${BASE}?preset=apply&job=${encodeURIComponent(slug)}`, signal, 'POST', {}),
    delete: (id: string, signal: AbortSignal) => request<void>(`${BASE}/${encodeURIComponent(id)}`, {
      authMode: 'required', sessionEpoch, signal, method: 'DELETE', expectsBody: false,
    }),
    conversation: (id: string) => {
      const path = `${BASE}/${encodeURIComponent(id)}`;
      async function turn(
        route: string,
        body: unknown,
        onEvent: (event: TurnEvent) => void,
        signal: AbortSignal,
      ) {
        const response = await request<Response>(`${path}/${route}`, {
          authMode: 'required', sessionEpoch, signal, method: 'POST', body,
          headers: { Accept: 'text/event-stream' }, responseType: 'stream', timeoutMs: 30_000,
        });
        // A sync with nothing new to say.
        if (response.status === 204) return;
        if (!response.body) throw new StreamInterrupted();
        try { await readTurn(response.body, onEvent); }
        catch (error) {
          if (signal.aborted) throw error;
          throw new StreamInterrupted();
        }
      }
      return {
        get: (signal: AbortSignal) => data<Transcript>(path, signal),
        cancel: (signal: AbortSignal) => request<void>(`${path}/cancel`, {
          authMode: 'required', sessionEpoch, signal, method: 'POST', expectsBody: false,
        }),
        send: (text: string, onEvent: (event: TurnEvent) => void, signal: AbortSignal) =>
          turn('messages', { text }, onEvent, signal),
        /** Has the assistant tell what happened to the application since it last spoke. */
        sync: (onEvent: (event: TurnEvent) => void, signal: AbortSignal) => turn('sync', {}, onEvent, signal),
      };
    },
  };
}
