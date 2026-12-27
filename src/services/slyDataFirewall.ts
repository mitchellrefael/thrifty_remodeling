import { SlyDataFieldKey, SlyDataPolicyAudit } from '../types';
import {
  recordTrustTraceEvent,
  updateSlyDataTraceState,
} from './trustTraceService';

export interface SlyDataFieldMeta {
  key: SlyDataFieldKey;
  label: string;
  category: 'shipping' | 'wallet' | 'identity';
  samplePreview: string;
}

export const SLY_DATA_FIELD_CATALOG: SlyDataFieldMeta[] = [
  {
    key: 'shippingAddress',
    label: 'Saved Shipping Address',
    category: 'shipping',
    samplePreview: 'Example Address (redacted in demo)',
  },
  {
    key: 'walletBalance',
    label: 'Escrow Wallet Balance & Vault ID',
    category: 'wallet',
    samplePreview: '$3,250.00 (Vault THRF-WLT-8841)',
  },
  {
    key: 'walletAccountLast4',
    label: 'Payment Card & Payout Last 4',
    category: 'wallet',
    samplePreview: 'Card •••• 4242 / Bank •••• 9918',
  },
  {
    key: 'buyerEmail',
    label: 'Account Email Address',
    category: 'identity',
    samplePreview: 'buyer@example.invalid',
  },
  {
    key: 'buyerPhone',
    label: 'Verified Phone Number',
    category: 'identity',
    samplePreview: '+1 (415) 555-0194',
  },
];

// Per-origin allow-list map. Missing origin => empty [] => strict DENY-BY-DEFAULT.
const allowListsByOrigin = new Map<string, Set<SlyDataFieldKey>>();
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const fn of listeners) {
    fn();
  }
}

export function subscribeToSlyDataPolicy(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPrivateSlyData(
  liveWalletBalance = 3250
): Record<SlyDataFieldKey, string> {
  return {
    shippingAddress: 'Example Address (redacted in demo)',
    walletBalance: `$${liveWalletBalance.toLocaleString()}.00 (Vault THRF-WLT-8841)`,
    walletAccountLast4: 'Card •••• 4242 / Payout •••• 9918',
    buyerEmail: 'buyer@example.invalid',
    buyerPhone: '+1 (415) 555-0194',
  };
}

export function getPeerSlyDataAllowList(targetOrigin: string): SlyDataFieldKey[] {
  const set = allowListsByOrigin.get(targetOrigin);
  return set ? Array.from(set) : [];
}

export function setPeerSlyDataAllowList(
  targetOrigin: string,
  allowedKeys: SlyDataFieldKey[]
) {
  allowListsByOrigin.set(targetOrigin, new Set(allowedKeys));
  const audit = applySlyDataPolicy(targetOrigin);
  updateSlyDataTraceState(audit.blockedKeys, audit.allowedKeys);
  notifyListeners();
}

export function togglePeerSlyDataField(
  targetOrigin: string,
  key: SlyDataFieldKey
): SlyDataFieldKey[] {
  const existing = new Set(allowListsByOrigin.get(targetOrigin) || []);
  if (existing.has(key)) {
    existing.delete(key);
  } else {
    existing.add(key);
  }
  allowListsByOrigin.set(targetOrigin, existing);
  const audit = applySlyDataPolicy(targetOrigin);
  updateSlyDataTraceState(audit.blockedKeys, audit.allowedKeys);
  recordTrustTraceEvent({
    category: 'SLY_DATA',
    outcome: existing.has(key) ? 'ALLOWED' : 'BLOCKED',
    title: `sly_data Field ${existing.has(key) ? 'Allow-Listed' : 'Blocked'}: ${key}`,
    detail: `Updated cross-origin policy for ${targetOrigin}. Blocked: [${audit.blockedKeys.join(', ') || 'none'}].`,
    origin: targetOrigin,
    blockedSlyFields: audit.blockedKeys,
    allowedSlyFields: audit.allowedKeys,
  });
  notifyListeners();
  return Array.from(existing);
}

export function clearPeerSlyDataAllowList(targetOrigin: string) {
  allowListsByOrigin.delete(targetOrigin);
  const audit = applySlyDataPolicy(targetOrigin);
  updateSlyDataTraceState(audit.blockedKeys, audit.allowedKeys);
  notifyListeners();
}

/**
 * Enforces strict DENY-BY-DEFAULT cross-origin filtering on private sly_data.
 * Only keys explicitly present in the user's per-origin allow-list are exposed;
 * all shipping addresses, wallet balances, payment details, and PII remain blocked.
 */
export function applySlyDataPolicy(
  targetOrigin: string,
  liveWalletBalance = 3250
): SlyDataPolicyAudit {
  const raw = getPrivateSlyData(liveWalletBalance);
  const allKeys = SLY_DATA_FIELD_CATALOG.map((f) => f.key);
  const sameOrigin =
    typeof window !== 'undefined' && targetOrigin === window.location.origin;

  if (sameOrigin) {
    return {
      targetOrigin,
      policyMode: 'deny_by_default',
      allowedKeys: allKeys,
      blockedKeys: [],
      sharedSnapshot: { ...raw },
    };
  }

  const allowedSet = allowListsByOrigin.get(targetOrigin) || new Set<SlyDataFieldKey>();
  const allowedKeys: SlyDataFieldKey[] = [];
  const blockedKeys: SlyDataFieldKey[] = [];
  const sharedSnapshot: Partial<Record<SlyDataFieldKey, string>> = {};

  for (const key of allKeys) {
    if (allowedSet.has(key)) {
      allowedKeys.push(key);
      sharedSnapshot[key] = raw[key];
    } else {
      blockedKeys.push(key);
    }
  }

  return {
    targetOrigin,
    policyMode: 'deny_by_default',
    allowedKeys,
    blockedKeys,
    sharedSnapshot,
  };
}
