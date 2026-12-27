import {
  NegotiationPolicyRules,
  NegotiationRound,
  NegotiationSessionResult,
  ProductItem,
} from '../types';
import { loadStaticAgentNetwork } from './browserAgentOrchestrator';
import { recordTrustTraceEvent } from './trustTraceService';

/**
 * Executes policy-bound multi-agent offer exchange in browser JS using
 * `extensions.policy_bound_negotiation` from `/agent-network.json`.
 *
 * Buyer agent (`thrifty_concierge`) never bids above `buyerMaxBudget`.
 * Seller agent (`valuation_negotiator`) never accepts below `sellerFloorPrice`.
 * Neither agent can lock escrow on its own — user approval is strictly required.
 */
export async function runPolicyBoundNegotiation(params: {
  item: ProductItem;
  buyerMaxBudget: number;
  openingOffer: number;
  maxRounds?: number;
}): Promise<NegotiationSessionResult> {
  const { item } = params;
  const spec = await loadStaticAgentNetwork().catch(() => null);
  const ext = spec?.extensions?.policy_bound_negotiation;

  const specMaxRounds = ext?.max_rounds ?? 4;
  const maxRounds = Math.max(1, Math.min(specMaxRounds, params.maxRounds ?? specMaxRounds));

  const buyerMaxBudget = Math.max(1, Math.round(params.buyerMaxBudget));
  const openingOffer = Math.max(1, Math.min(buyerMaxBudget, Math.round(params.openingOffer)));
  const sellerFloorPrice = Math.max(
    1,
    Math.round(item.authenticity?.marketValuation?.min || Math.round(item.price * 0.88))
  );

  const rules: NegotiationPolicyRules = {
    buyerMaxBudget,
    openingOffer,
    sellerFloorPrice,
    maxRounds,
  };

  const rounds: NegotiationRound[] = [];
  let currentBuyerOffer = openingOffer;
  let currentSellerAsk = item.price;
  let agreedPrice: number | null = null;

  for (let r = 1; r <= maxRounds; r++) {
    // Immediate agreement if opening/current buyer offer meets seller ask or sits near seller floor on final round
    if (currentBuyerOffer >= currentSellerAsk) {
      agreedPrice = currentBuyerOffer;
      rounds.push({
        round: r,
        buyerOffer: currentBuyerOffer,
        sellerCounter: currentBuyerOffer,
        buyerAgentNote: `thrifty_concierge submitted $${currentBuyerOffer.toLocaleString()} (<= max budget $${buyerMaxBudget.toLocaleString()}).`,
        sellerAgentNote: `valuation_negotiator accepted $${currentBuyerOffer.toLocaleString()} (>= verified floor $${sellerFloorPrice.toLocaleString()}).`,
        accepted: true,
      });
      break;
    }

    // Seller agent computes bounded concession without dropping below verified market floor
    const gapToFloor = currentSellerAsk - sellerFloorPrice;
    const concession =
      r === maxRounds
        ? gapToFloor
        : Math.max(10, Math.round(gapToFloor * (0.42 + r * 0.12)));
    const nextSellerCounter = Math.max(sellerFloorPrice, currentSellerAsk - concession);

    // Check if buyer budget allows meeting seller counter
    if (currentBuyerOffer >= nextSellerCounter) {
      agreedPrice = nextSellerCounter;
      rounds.push({
        round: r,
        buyerOffer: currentBuyerOffer,
        sellerCounter: nextSellerCounter,
        buyerAgentNote: `thrifty_concierge offered $${currentBuyerOffer.toLocaleString()} within user cap.`,
        sellerAgentNote: `valuation_negotiator met at $${nextSellerCounter.toLocaleString()} (above $${sellerFloorPrice.toLocaleString()} floor).`,
        accepted: true,
      });
      break;
    }

    // Midpoint check on convergence when seller counter is <= buyerMaxBudget
    const buyerHeadroom = buyerMaxBudget - currentBuyerOffer;
    const canConvergeThisRound =
      nextSellerCounter <= buyerMaxBudget &&
      (r === maxRounds || nextSellerCounter - currentBuyerOffer <= Math.max(40, buyerHeadroom));

    if (canConvergeThisRound && r > 1) {
      const convergedPrice = Math.min(
        buyerMaxBudget,
        Math.max(sellerFloorPrice, Math.round((currentBuyerOffer + nextSellerCounter) / 2))
      );
      agreedPrice = convergedPrice;
      rounds.push({
        round: r,
        buyerOffer: convergedPrice,
        sellerCounter: convergedPrice,
        buyerAgentNote: `thrifty_concierge stepped to midpoint $${convergedPrice.toLocaleString()} (<= max $${buyerMaxBudget.toLocaleString()}).`,
        sellerAgentNote: `valuation_negotiator accepted midpoint $${convergedPrice.toLocaleString()} (>= floor $${sellerFloorPrice.toLocaleString()}).`,
        accepted: true,
      });
      break;
    }

    rounds.push({
      round: r,
      buyerOffer: currentBuyerOffer,
      sellerCounter: nextSellerCounter,
      buyerAgentNote: `thrifty_concierge bid $${currentBuyerOffer.toLocaleString()} (strictly capped at $${buyerMaxBudget.toLocaleString()}).`,
      sellerAgentNote: `valuation_negotiator countered at $${nextSellerCounter.toLocaleString()} (holding >= $${sellerFloorPrice.toLocaleString()} floor).`,
      accepted: false,
    });

    currentSellerAsk = nextSellerCounter;

    // Advance buyer offer cautiously toward seller counter without ever exceeding buyerMaxBudget
    if (r < maxRounds) {
      const targetMid = Math.round((currentBuyerOffer + nextSellerCounter) / 2);
      const nextStep = Math.max(
        currentBuyerOffer + Math.min(buyerHeadroom, Math.max(15, Math.round(buyerHeadroom * 0.55))),
        Math.min(buyerMaxBudget, targetMid)
      );
      currentBuyerOffer = Math.min(buyerMaxBudget, nextStep);
    }
  }

  // Final check if seller's last counter was within buyer's max budget
  if (agreedPrice === null && currentSellerAsk <= buyerMaxBudget && currentSellerAsk >= sellerFloorPrice) {
    agreedPrice = currentSellerAsk;
    rounds[rounds.length - 1] = {
      ...rounds[rounds.length - 1],
      buyerOffer: currentSellerAsk,
      sellerCounter: currentSellerAsk,
      sellerAgentNote: `Final round convergence at $${currentSellerAsk.toLocaleString()} within both policies.`,
      accepted: true,
    };
  }

  const policyCompliant =
    agreedPrice !== null
      ? agreedPrice <= buyerMaxBudget && agreedPrice >= sellerFloorPrice
      : true;

  if (agreedPrice !== null) {
    recordTrustTraceEvent({
      category: 'ROUTING',
      outcome: 'OK',
      title: `Policy Negotiation Converged ($${agreedPrice.toLocaleString()})`,
      detail: `thrifty_concierge ↔ valuation_negotiator agreed in ${rounds.length} round(s) within [$${sellerFloorPrice.toLocaleString()}, $${buyerMaxBudget.toLocaleString()}]. Awaiting explicit user approval before escrow lock.`,
      activeAgent: 'valuation_negotiator',
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
    return {
      specExtensionId: 'policy_bound_negotiation',
      status: 'PROPOSAL_AGREED',
      itemId: item.id,
      itemTitle: item.title,
      askingPrice: item.price,
      rules,
      rounds,
      finalAgreedPrice: agreedPrice,
      policyCompliant,
      requiresUserApprovalBeforeLock: true,
      summary: `Agents converged at $${agreedPrice.toLocaleString()} in ${rounds.length} round(s) (saving $${(item.price - agreedPrice).toLocaleString()} off asking). Awaiting your approval before locking escrow.`,
    };
  }

  recordTrustTraceEvent({
    category: 'FAIL_CLOSED',
    outcome: 'FAIL_CLOSED',
    title: 'Negotiation Terminated Fail-Closed (Policy Bounds)',
    detail: `Buyer cap ($${buyerMaxBudget.toLocaleString()}) stayed below seller valuation floor ($${sellerFloorPrice.toLocaleString()}). Zero funds locked.`,
    activeAgent: 'valuation_negotiator',
    origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    errorCode: 'ERR_NEGOTIATION_OUTSIDE_POLICY_BAND',
  });

  return {
    specExtensionId: 'policy_bound_negotiation',
    status: 'NO_DEAL_WITHIN_POLICY',
    itemId: item.id,
    itemTitle: item.title,
    askingPrice: item.price,
    rules,
    rounds,
    finalAgreedPrice: null,
    policyCompliant: true,
    requiresUserApprovalBeforeLock: true,
    summary: `No agreement reached: your max budget ($${buyerMaxBudget.toLocaleString()}) remained below seller's verified valuation floor ($${sellerFloorPrice.toLocaleString()}). Zero funds were locked.`,
  };
}
