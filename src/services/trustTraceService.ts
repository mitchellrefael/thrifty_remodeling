import { SlyDataFieldKey } from '../types';

export type TraceCategory =
  | 'ROUTING'
  | 'ORIGIN_CONTACT'
  | 'CONSENT'
  | 'SLY_DATA'
  | 'WRITE_GATE'
  | 'FAIL_CLOSED';

export type TraceOutcome =
  | 'OK'
  | 'ALLOWED'
  | 'BLOCKED'
  | 'DENIED'
  | 'FAIL_CLOSED'
  | 'UNKNOWN_OUTCOME';

export interface TrustTraceEvent {
  id: string;
  timestamp: string;
  category: TraceCategory;
  outcome: TraceOutcome;
  title: string;
  detail: string;
  activeRouter?: string;
  activeAgent?: string;
  origin?: string;
  consentDecision?: 'GRANTED' | 'DENIED' | 'AWAITING' | 'NOT_REQUESTED';
  blockedSlyFields?: SlyDataFieldKey[];
  allowedSlyFields?: SlyDataFieldKey[];
  errorCode?: string;
}

export interface ContactedOriginRecord {
  origin: string;
  label: string;
  status: 'TRUSTED_SELF' | 'CONSENTED' | 'DENIED' | 'BLOCKED_FAIL_CLOSED';
  transport?: string;
  lastContactedAt: string;
}

export interface TrustTraceSnapshot {
  activeRouter: string;
  activeAgent: string;
  lastHops: string[];
  contactedOrigins: ContactedOriginRecord[];
  latestConsentDecision: {
    origin: string;
    decision: 'GRANTED' | 'DENIED' | 'AWAITING' | 'NONE';
    updatedAt: string;
  };
  blockedSlyFields: SlyDataFieldKey[];
  allowedSlyFields: SlyDataFieldKey[];
  failClosedCount: number;
  events: TrustTraceEvent[];
}

const DEFAULT_BLOCKED_SLY_FIELDS: SlyDataFieldKey[] = [
  'shippingAddress',
  'walletBalance',
  'walletAccountLast4',
  'buyerEmail',
  'buyerPhone',
];

function getSelfOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://thrifty.local';
}

let snapshot: TrustTraceSnapshot = {
  activeRouter: 'default_llm_router (gemini-3.8-flash)',
  activeAgent: 'thrifty_concierge',
  lastHops: ['thrifty_concierge'],
  contactedOrigins: [
    {
      origin: getSelfOrigin(),
      label: 'Thrifty First-Party Origin',
      status: 'TRUSTED_SELF',
      transport: 'same_origin',
      lastContactedAt: new Date().toISOString(),
    },
  ],
  latestConsentDecision: {
    origin: 'http://127.0.0.1:3001',
    decision: 'NONE',
    updatedAt: new Date().toISOString(),
  },
  blockedSlyFields: [...DEFAULT_BLOCKED_SLY_FIELDS],
  allowedSlyFields: [],
  failClosedCount: 0,
  events: [
    {
      id: 'trace-boot-1',
      timestamp: new Date().toISOString(),
      category: 'SLY_DATA',
      outcome: 'BLOCKED',
      title: 'Cross-Origin sly_data Firewall Initialized',
      detail:
        'All 5 private fields (shippingAddress, walletBalance, walletAccountLast4, buyerEmail, buyerPhone) are set to deny-by-default.',
      activeRouter: 'browser_js',
      activeAgent: 'thrifty_concierge',
      origin: getSelfOrigin(),
      blockedSlyFields: [...DEFAULT_BLOCKED_SLY_FIELDS],
      allowedSlyFields: [],
    },
  ],
};

const listeners = new Set<(snap: TrustTraceSnapshot) => void>();

function cloneSnapshot(): TrustTraceSnapshot {
  return {
    ...snapshot,
    lastHops: [...snapshot.lastHops],
    contactedOrigins: snapshot.contactedOrigins.map((o) => ({ ...o })),
    latestConsentDecision: { ...snapshot.latestConsentDecision },
    blockedSlyFields: [...snapshot.blockedSlyFields],
    allowedSlyFields: [...snapshot.allowedSlyFields],
    events: snapshot.events.map((e) => ({ ...e })),
  };
}

function emit() {
  const copy = cloneSnapshot();
  for (const listener of listeners) {
    listener(copy);
  }
}

export function subscribeToTrustTrace(
  listener: (snap: TrustTraceSnapshot) => void
): () => void {
  listeners.add(listener);
  listener(cloneSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function getTrustTraceSnapshot(): TrustTraceSnapshot {
  return cloneSnapshot();
}

export function recordTrustTraceEvent(
  eventInput: Omit<TrustTraceEvent, 'id' | 'timestamp'>
) {
  const now = new Date().toISOString();
  const event: TrustTraceEvent = {
    ...eventInput,
    id: `trace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
  };

  if (event.activeRouter) {
    snapshot.activeRouter = event.activeRouter;
  }
  if (event.activeAgent) {
    snapshot.activeAgent = event.activeAgent;
  }
  if (Array.isArray(event.blockedSlyFields)) {
    snapshot.blockedSlyFields = [...event.blockedSlyFields];
  }
  if (Array.isArray(event.allowedSlyFields)) {
    snapshot.allowedSlyFields = [...event.allowedSlyFields];
  }
  if (event.outcome === 'FAIL_CLOSED') {
    snapshot.failClosedCount += 1;
  }

  snapshot.events = [event, ...snapshot.events].slice(0, 40);
  emit();
}

export function updateTraceRoutingState(params: {
  activeRouter: string;
  activeAgent: string;
  hops: string[];
}) {
  snapshot.activeRouter = params.activeRouter;
  snapshot.activeAgent = params.activeAgent;
  snapshot.lastHops = [...params.hops];
  emit();
}

export function upsertContactedOrigin(record: Omit<ContactedOriginRecord, 'lastContactedAt'>) {
  const now = new Date().toISOString();
  const idx = snapshot.contactedOrigins.findIndex((o) => o.origin === record.origin);
  const next: ContactedOriginRecord = { ...record, lastContactedAt: now };
  if (idx >= 0) {
    snapshot.contactedOrigins[idx] = next;
  } else {
    snapshot.contactedOrigins = [next, ...snapshot.contactedOrigins];
  }
  emit();
}

export function updateConsentTraceState(
  origin: string,
  decision: 'GRANTED' | 'DENIED' | 'AWAITING' | 'NONE'
) {
  snapshot.latestConsentDecision = {
    origin,
    decision,
    updatedAt: new Date().toISOString(),
  };
  emit();
}

export function updateSlyDataTraceState(
  blockedKeys: SlyDataFieldKey[],
  allowedKeys: SlyDataFieldKey[]
) {
  snapshot.blockedSlyFields = [...blockedKeys];
  snapshot.allowedSlyFields = [...allowedKeys];
  emit();
}

export function clearTrustTraceLog() {
  const now = new Date().toISOString();
  snapshot = {
    ...snapshot,
    failClosedCount: 0,
    events: [
      {
        id: `trace-reset-${Date.now()}`,
        timestamp: now,
        category: 'ROUTING',
        outcome: 'OK',
        title: 'Trust & Trace Log Cleared',
        detail: 'Ready to record next multi-agent routing, consent, sly_data, and fail-closed checks.',
        activeRouter: snapshot.activeRouter,
        activeAgent: snapshot.activeAgent,
        origin: getSelfOrigin(),
        blockedSlyFields: [...snapshot.blockedSlyFields],
        allowedSlyFields: [...snapshot.allowedSlyFields],
      },
    ],
  };
  emit();
}
