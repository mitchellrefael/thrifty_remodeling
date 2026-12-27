import { LocalSiteActionId, LocalSiteActionSpec } from '../types';
import { recordTrustTraceEvent } from './trustTraceService';

export const LOCAL_SITE_ACTIONS: Record<LocalSiteActionId, LocalSiteActionSpec> = {
  lock_escrow_balance: {
    id: 'lock_escrow_balance',
    title: 'Lock Escrow Balance',
    description:
      'Lock buyer Escrow Balance funds into neutral escrow vault hold for an order or reserve.',
    endpoint: '/api/escrow/lock',
    method: 'POST',
    requires_user_approval: true,
    confirmation_owner: 'browser_runtime',
    retry_on_timeout: false,
    timeout_ms: 8000,
  },
  release_escrow_funds: {
    id: 'release_escrow_funds',
    title: 'Release Escrow Funds',
    description:
      'Finalize physical inspection and release vaulted funds to the seller.',
    endpoint: '/api/orders/:id/release-funds',
    method: 'POST',
    requires_user_approval: true,
    confirmation_owner: 'browser_runtime',
    retry_on_timeout: false,
    timeout_ms: 8000,
  },
  publish_verified_listing: {
    id: 'publish_verified_listing',
    title: 'Publish Verified Listing',
    description:
      'Publish an AI-verified pre-loved item to the live Thrifty marketplace catalog.',
    endpoint: '/api/items',
    method: 'POST',
    requires_user_approval: true,
    confirmation_owner: 'browser_runtime',
    retry_on_timeout: false,
    timeout_ms: 8000,
  },
};

export interface SiteActionExecutionRequest {
  summary: string;
  targetLabel: string;
  amountUsd?: number;
  currentBalanceUsd?: number;
  endpointOverride?: string;
  payload: Record<string, any>;
  initiatedBy?: 'user_ui' | 'browser_agent';
}

export interface PendingApprovalState {
  requestId: string;
  action: LocalSiteActionSpec;
  request: SiteActionExecutionRequest;
  idempotencyKey: string;
  phase: 'AWAITING_APPROVAL' | 'EXECUTING' | 'UNKNOWN_OUTCOME';
  outcomeMessage?: string;
}

export interface SiteActionOutcome<T = any> {
  status: 'SUCCEEDED' | 'CANCELLED_BY_USER' | 'UNKNOWN_OUTCOME' | 'FAILED';
  actionId: LocalSiteActionId;
  idempotencyKey: string;
  retryAttempted: false;
  message: string;
  data?: T;
}

type Listener = (state: PendingApprovalState | null) => void;

let currentPending: PendingApprovalState | null = null;
let approvalResolver:
  | ((decision: { approved: boolean; simulateTimeout?: boolean }) => void)
  | null = null;
let outcomeAcknowledger: (() => void) | null = null;

const listeners = new Set<Listener>();

function emit() {
  for (const fn of listeners) {
    fn(currentPending ? { ...currentPending } : null);
  }
}

export function subscribeToSiteActionRuntime(listener: Listener): () => void {
  listeners.add(listener);
  listener(currentPending ? { ...currentPending } : null);
  return () => {
    listeners.delete(listener);
  };
}

export function submitUserApprovalDecision(
  approved: boolean,
  options?: { simulateTimeout?: boolean }
) {
  if (approvalResolver) {
    const resolve = approvalResolver;
    approvalResolver = null;
    resolve({ approved, simulateTimeout: Boolean(options?.simulateTimeout) });
  }
}

export function dismissSiteActionOutcomeModal() {
  currentPending = null;
  if (outcomeAcknowledger) {
    const ack = outcomeAcknowledger;
    outcomeAcknowledger = null;
    ack();
  }
  emit();
}

/**
 * Runtime-owned gate for all sensitive local site writes.
 * 1. Always blocks for explicit runtime-owned user confirmation before dispatching POST.
 * 2. Executes at most ONE write attempt with an AbortController timeout.
 * 3. If the request times out after write dispatch begins, NEVER automatically retries;
 *    instead reports status = 'UNKNOWN_OUTCOME' with the idempotencyKey.
 */
export async function executeProtectedSiteAction<T = any>(
  actionId: LocalSiteActionId,
  request: SiteActionExecutionRequest
): Promise<SiteActionOutcome<T>> {
  const action = LOCAL_SITE_ACTIONS[actionId];
  const idempotencyKey = `thrf_act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const requestId = `req_${Date.now()}`;

  // Wait if another approval modal is active (serialize sensitive writes)
  if (currentPending) {
    return {
      status: 'CANCELLED_BY_USER',
      actionId,
      idempotencyKey,
      retryAttempted: false,
      message: 'Another write confirmation is already in progress.',
    };
  }

  currentPending = {
    requestId,
    action,
    request,
    idempotencyKey,
    phase: 'AWAITING_APPROVAL',
  };
  emit();
  recordTrustTraceEvent({
    category: 'WRITE_GATE',
    outcome: 'OK',
    title: `Runtime Write Approval Requested: ${action.id}`,
    detail: request.summary,
    activeAgent: request.initiatedBy === 'browser_agent' ? 'escrow' : 'thrifty_concierge',
    origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    consentDecision: 'AWAITING',
  });

  const decision = await new Promise<{ approved: boolean; simulateTimeout?: boolean }>(
    (resolve) => {
      approvalResolver = resolve;
    }
  );

  if (!decision.approved) {
    currentPending = null;
    emit();
    recordTrustTraceEvent({
      category: 'WRITE_GATE',
      outcome: 'DENIED',
      title: `Write Cancelled by User: ${action.id}`,
      detail: `User rejected "${action.title}". Zero state changes sent.`,
      activeAgent: 'escrow',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      consentDecision: 'DENIED',
      errorCode: 'ERR_WRITE_CANCELLED_BY_USER',
    });
    return {
      status: 'CANCELLED_BY_USER',
      actionId,
      idempotencyKey,
      retryAttempted: false,
      message: `User declined "${action.title}". No write request was sent.`,
    };
  }

  // Transition to EXECUTING
  currentPending = {
    ...currentPending,
    phase: 'EXECUTING',
  };
  emit();

  const endpoint = request.endpointOverride || action.endpoint;
  const simulateTimeout = Boolean(decision.simulateTimeout);
  // When simulating a post-dispatch timeout, abort at 900ms while server writes and holds 2800ms
  const effectiveTimeoutMs = simulateTimeout ? 900 : action.timeout_ms;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), effectiveTimeoutMs);

  try {
    // SINGLE ATTEMPT ONLY — never retry automatically if a write times out after dispatch
    const response = await fetch(endpoint, {
      method: action.method,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey,
        'X-User-Approved': 'runtime_confirmed',
        ...(simulateTimeout ? { 'X-Simulate-Timeout': 'true' } : {}),
      },
      body: JSON.stringify({
        ...request.payload,
        idempotencyKey,
        ...(simulateTimeout ? { simulateTimeout: true } : {}),
      }),
    });

    window.clearTimeout(timer);

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      currentPending = null;
      emit();
      recordTrustTraceEvent({
        category: 'FAIL_CLOSED',
        outcome: 'FAIL_CLOSED',
        title: `Server Policy Rejected Write (${response.status}): ${action.id}`,
        detail: data?.error || `Server rejected write with HTTP ${response.status}. Zero escrow funds mutated.`,
        activeAgent: 'escrow',
        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        errorCode: `HTTP_${response.status}_POLICY_REJECTED`,
      });
      return {
        status: 'FAILED',
        actionId,
        idempotencyKey,
        retryAttempted: false,
        message: data?.error || `Server rejected write with HTTP ${response.status}.`,
        data,
      };
    }

    currentPending = null;
    emit();
    recordTrustTraceEvent({
      category: 'WRITE_GATE',
      outcome: 'ALLOWED',
      title: `Write Confirmed & Settled: ${action.id}`,
      detail: data?.receipt?.receiptId
        ? `Executed with X-User-Approved: runtime_confirmed. Signed receipt ${data.receipt.receiptId} issued.`
        : data?.message || `"${action.title}" completed with user approval.`,
      activeAgent: 'escrow',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      consentDecision: 'GRANTED',
    });
    window.dispatchEvent(new CustomEvent('thrifty:state-updated'));
    return {
      status: 'SUCCEEDED',
      actionId,
      idempotencyKey,
      retryAttempted: false,
      message: data?.message || `"${action.title}" completed with user approval.`,
      data,
    };
  } catch (err: any) {
    window.clearTimeout(timer);
    const isAbortOrNetwork =
      err?.name === 'AbortError' || err instanceof TypeError;

    const unknownMsg = isAbortOrNetwork
      ? `Write request timed out after dispatch (${effectiveTimeoutMs}ms). Outcome is UNKNOWN — automatic retry is disabled to prevent double locks or duplicate charges. Inspect My Orders or refresh the Escrow Vault before taking further action.`
      : `Unexpected interruption after write dispatch (${err?.message || 'unknown error'}). Outcome is UNKNOWN — no automatic retry was performed.`;

    recordTrustTraceEvent({
      category: 'WRITE_GATE',
      outcome: 'UNKNOWN_OUTCOME',
      title: `Write Timeout → UNKNOWN_OUTCOME (No Retry)`,
      detail: unknownMsg,
      activeAgent: 'escrow',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      errorCode: 'ERR_POST_DISPATCH_TIMEOUT_NO_RETRY',
    });

    // Keep modal open in UNKNOWN_OUTCOME state so the user clearly sees the warning
    currentPending = {
      requestId,
      action,
      request,
      idempotencyKey,
      phase: 'UNKNOWN_OUTCOME',
      outcomeMessage: unknownMsg,
    };
    emit();
    window.dispatchEvent(new CustomEvent('thrifty:state-updated'));

    await new Promise<void>((resolve) => {
      outcomeAcknowledger = resolve;
    });

    return {
      status: 'UNKNOWN_OUTCOME',
      actionId,
      idempotencyKey,
      retryAttempted: false,
      message: unknownMsg,
    };
  }
}
