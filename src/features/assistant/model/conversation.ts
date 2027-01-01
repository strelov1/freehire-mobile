import { ApiError } from '@/lib/transport';
import { initChat, reduceTurnEvent, type ChatState } from './chat';
import { StreamInterrupted } from './stream';
import { eventsFromTranscript, type SessionSummary, type StoredMessage, type TurnEvent } from './wire';

// A stream can go silent without ever ending, and one pending check holds back all the later
// ones. Longer than a wait in the server's queue and the telling after it.
const SYNC_DEADLINE_MS = 3 * 60_000;

type Transcript = { session: SessionSummary; messages: StoredMessage[] };
const storedChat = (transcript: Transcript) =>
  eventsFromTranscript(transcript.messages ?? []).reduce(reduceTurnEvent, initChat());

export interface ConversationApi {
  get: (signal: AbortSignal) => Promise<Transcript>;
  send: (text: string, onEvent: (event: TurnEvent) => void, signal: AbortSignal) => Promise<void>;
  cancel: (signal: AbortSignal) => Promise<void>;
  sync?: (onEvent: (event: TurnEvent) => void, signal: AbortSignal) => Promise<void>;
}
interface Snapshot {
  chat: ChatState;
  draft: string;
  label: string;
  phase: 'loading' | 'ready' | 'sending' | 'recovering' | 'error';
  error: string | null;
  unavailable: boolean;
  stopRequested: boolean;
  /** An apply conversation, which follows its application between messages. */
  followsApplication: boolean;
  /** The assistant is telling what happened. Not the reader's turn: they can still type and send. */
  narrating: boolean;
}
export function assistantError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 404) return 'This conversation is no longer available.';
    if (error.serverError) return error.serverError;
    if (error.kind === 'offline') return 'You appear to be offline. Check your connection and try again.';
    if (error.status === 402) return 'You have reached your assistant limit. Check your plan to continue.';
    return 'Could not reach the assistant. Please try again.';
  }
  return error instanceof Error ? error.message : 'Could not reach the assistant. Please try again.';
}

/** Owns one account's conversation. Detaching a reader never cancels server work. */
export class Conversation {
  private snapshot: Snapshot = { chat: initChat(), draft: '', label: 'Assistant', phase: 'loading', error: null, unavailable: false, stopRequested: false, followsApplication: false, narrating: false };
  private listeners = new Set<() => void>();
  private operation?: AbortController;
  private generation = 0;
  private stopController?: AbortController;
  private interrupted = false;
  private syncController?: AbortController;
  // The plan refused a check; every later one would be refused the same way.
  private syncRefused = false;
  // A narration may have been stored that this screen never showed. The server moves its
  // cursor whether or not anyone read it, so only the transcript still holds it.
  private missed = false;
  constructor(private api: ConversationApi, private recovery?: { initial: boolean; changed: (value: boolean) => void }) {
    this.interrupted = recovery?.initial ?? false;
  }
  private setInterrupted(value: boolean) {
    this.interrupted = value;
    this.recovery?.changed(value);
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private update(change: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }
  setDraft = (draft: string) => this.update({ draft });
  detach = () => {
    if (this.snapshot.phase === 'sending') this.setInterrupted(true);
    this.generation++;
    this.operation?.abort();
    this.syncController?.abort();
    this.stopController?.abort();
    this.update({ chat: reduceTurnEvent(this.snapshot.chat, { type: 'result' }), phase: this.interrupted ? 'recovering' : this.snapshot.phase, narrating: false });
  };
  load = async () => {
    if (this.snapshot.phase === 'sending') return;
    this.operation?.abort();
    const controller = new AbortController();
    this.operation = controller;
    const generation = ++this.generation;
    this.update({ phase: 'loading', error: null, narrating: false });
    try {
      const transcript = await this.api.get(controller.signal);
      if (generation !== this.generation) return;
      if (transcript.session.preset === 'tailor' || transcript.session.preset === 'browse') {
        this.update({ phase: 'error', unavailable: true, error: 'Open this conversation in its web workspace.' });
        return;
      }
      this.update({
        chat: storedChat(transcript),
        label: transcript.session.label || 'Assistant',
        phase: this.interrupted ? 'recovering' : 'ready', unavailable: false,
        followsApplication: transcript.session.preset === 'apply',
      });
    } catch (error) {
      if (generation !== this.generation) return;
      this.update({ phase: 'error', error: assistantError(error), unavailable: error instanceof ApiError && error.status === 404 });
    }
  };
  send = async () => {
    const text = this.snapshot.draft.trim();
    if (!text || !['ready', 'recovering'].includes(this.snapshot.phase) || this.snapshot.unavailable) return;
    this.operation?.abort();
    const controller = new AbortController();
    this.operation = controller;
    const generation = ++this.generation;
    const wasInterrupted = this.interrupted;
    let accepted = false;
    // Close a narration this message talks over, so the reply does not run into it.
    this.update({
      phase: 'sending', error: null, draft: '', stopRequested: false, narrating: false,
      chat: this.snapshot.narrating ? reduceTurnEvent(this.snapshot.chat, { type: 'result' }) : this.snapshot.chat,
    });
    try {
      await this.api.send(text, (event) => {
        if (generation !== this.generation) return;
        if (event.type === 'user_prompt') {
          accepted = true;
          this.setInterrupted(false);
        }
        this.update({ chat: reduceTurnEvent(this.snapshot.chat, event) });
      }, controller.signal);
      if (generation !== this.generation) return;
      this.update({ phase: this.interrupted ? 'recovering' : 'ready', stopRequested: false, draft: accepted ? '' : text });
    } catch (error) {
      if (generation !== this.generation) return;
      // A network loss after submission is ambiguous: recover, never offer an automatic resend.
      const interrupted = error instanceof StreamInterrupted || (error instanceof ApiError && ['offline', 'timeout'].includes(error.kind));
      this.setInterrupted(interrupted || (!accepted && wasInterrupted));
      this.update({
        phase: this.interrupted ? 'recovering' : 'ready', error: assistantError(error), stopRequested: false,
        draft: !accepted && !interrupted ? text : '',
        chat: reduceTurnEvent(this.snapshot.chat, { type: 'result' }),
      });
    } finally {
      controller.abort();
    }
  };
  /**
   * Asks whether the application moved, and shows what the assistant says about
   * it. A check with nothing new changes nothing on screen.
   */
  sync = async () => {
    const pending = this.syncController && !this.syncController.signal.aborted;
    // An interrupted message leaves the chat recovering for good; the application still moves.
    if (!this.api.sync || this.syncRefused || pending || !this.settled()) return;
    const controller = new AbortController();
    this.syncController = controller;
    const generation = this.generation;
    const deadline = setTimeout(() => controller.abort(), SYNC_DEADLINE_MS);
    let told = false;
    try {
      await this.api.sync((event) => {
        // A wait behind a turn this screen never saw, a failed telling, or an end with
        // nothing told: what happened is in the transcript, if anywhere.
        if (event.type === 'queued' || (event.type === 'result' && (event.is_error || !told))) this.missed = true;
        else if (event.type !== 'result') told = true;
        // A message sent or a reload since the check began supersedes it.
        if (generation !== this.generation) {
          this.missed = true;
          return;
        }
        this.update({ chat: reduceTurnEvent(this.snapshot.chat, event), narrating: event.type !== 'result' });
      }, controller.signal);
      // The check has settled, so anything overtaken or cut off earlier is stored by now.
      // Read it without `load`: nobody asked, so the composer stays as it is.
      if (this.missed && generation === this.generation && this.settled()) {
        const transcript = await this.api.get(controller.signal);
        if (generation !== this.generation) return;
        this.missed = false;
        this.update({ chat: storedChat(transcript) });
      }
    } catch (error) {
      // Left for the next check: the reader did not ask for this one.
      if (error instanceof ApiError && error.status === 402) this.syncRefused = true;
      else this.missed = true;
      if (this.snapshot.narrating && generation === this.generation) {
        this.update({ chat: reduceTurnEvent(this.snapshot.chat, { type: 'result' }), narrating: false });
      }
    } finally {
      clearTimeout(deadline);
      controller.abort();
    }
  };
  private settled() {
    return this.snapshot.phase === 'ready' || this.snapshot.phase === 'recovering';
  }
  stop = async () => {
    // Keep reading until the terminal event; offline must not pretend the server stopped.
    if (this.stopController && !this.stopController.signal.aborted) return;
    const controller = new AbortController();
    this.stopController = controller;
    const generation = this.generation;
    const attachedAtStop = this.snapshot.phase === 'sending';
    this.update({ stopRequested: true, error: null });
    try {
      await this.api.cancel(controller.signal);
      if (generation !== this.generation) return;
      // A 204 acknowledges the request; only the terminal SSE frame confirms completion.
      if (this.snapshot.phase === 'sending' || (attachedAtStop && this.snapshot.phase === 'ready')) return;
      this.setInterrupted(true);
      this.update({ phase: 'recovering', error: null, stopRequested: true });
      await this.load();
    } catch (error) {
      if (generation === this.generation) this.update({ stopRequested: false, error: `Could not stop the assistant. ${assistantError(error)}` });
    } finally {
      if (this.stopController === controller) this.stopController = undefined;
    }
  };
}
