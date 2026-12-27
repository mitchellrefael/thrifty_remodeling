// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// This module wraps Thrifty's existing same-origin REST APIs (/api/items,
// /api/orders, /api/mcp/vericheck, /api/escrow/lock, /api/orders/:id/release-funds).
// The React page keeps its own state; after every successful write this module
// dispatches window 'thrifty:state-updated', which the React app already listens
// for, so the page updates immediately without a reload.
//
// Operations return {ok: false, reason} when they refuse input, before changing
// anything, and throw only on unexpected failures. A throw is reported as "unknown".
// Irreversible writes are sent with X-User-Approved: runtime_confirmed and an
// X-Idempotency-Key, exactly once — a timeout after dispatch is returned as an
// UNKNOWN status and never retried automatically.

const SITE_ORIGIN = new URL(".", import.meta.url).origin;

/** Same-origin helper that never follows cross-origin redirects. */
async function apiFetch(path, init = {}) {
  return fetch(path, { credentials: "same-origin", ...init });
}

/** Generate a per-write idempotency key. */
function newIdempotencyKey(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** The exact Thrifty escrow policy, as enforced by the checkout and escrow flows. */
function thriftyEscrowPolicy() {
  return {
    buyerFeeUsd: 0,
    inspectionWindowHours: 48,
    policy: [
      "Buyer escrow fee: $0 — Thrifty charges buyers no escrow fee on any purchase.",
      "48-hour inspection window: after the courier marks the order delivered, you have 48 hours to physically inspect stitching, hardware, and authenticity.",
      "Dispute refund: if the item fails authenticity verification or does not match the listing condition during the inspection window, open a dispute and the vaulted funds are refunded to you in full.",
      "Funds release: if you do not open a dispute within the 48-hour window, the escrowed funds are released to the seller.",
      "All listings, balances, and escrow receipts in this demo are simulated in-memory data.",
    ],
  };
}

/**
 * Describes the site's operations as actions the agents can call.
 *
 * Each action wraps a same-origin API the page already uses, so the assistant and
 * the manual UI share one set of server-side rules. The runtime validates arguments
 * against inputSchema before execute runs, and asks the visitor to confirm
 * "irreversible" actions first.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.searchMarketplaceAction());
    actions.register(SiteActions.publishVerifiedListingAction());
    actions.register(SiteActions.verifySerialArchiveAction());
    actions.register(SiteActions.inspectAuthenticityCertificateAction());
    actions.register(SiteActions.scoreAuthenticitySignalsAction());
    actions.register(SiteActions.checkEscrowStatusAction());
    actions.register(SiteActions.explainEscrowPolicyAction());
    actions.register(SiteActions.evaluateMarketOfferAction());
    actions.register(SiteActions.lockEscrowBalanceAction());
    actions.register(SiteActions.releaseEscrowFundsAction());
  }

  // ------------------------------ Reads ------------------------------ //

  /**
   * Describe the marketplace search action.
   *
   * :return: The action definition.
   */
  static searchMarketplaceAction() {
    return {
      name: "search_marketplace",
      description:
        "Read the live marketplace catalog (GET /api/items), optionally filtered by a text query, category, and a maximum price in USD. Returns id, title, brand, category, price, condition, status, verification summary, and market valuation (min, max, recommendedPrice) for each listing. Call it before answering any question about what is for sale.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: {
            type: "string",
            maxLength: 120,
            description: "Optional words to match in the listing title, brand, or description.",
          },
          category: {
            type: "string",
            maxLength: 60,
            description:
              "Optional exact category, such as 'Watches & Jewelry', 'Designer Bags', 'Sneakers', 'Vintage Streetwear', 'Collectibles & Cameras', 'Electronics & Audio' or 'General'.",
          },
          maxPrice: {
            type: "integer",
            minimum: 1,
            maximum: 1000000,
            description: "Optional price ceiling in USD; listings above it are excluded.",
          },
        },
      },
      execute: SiteActions.searchMarketplace,
    };
  }

  /**
   * Search the marketplace through the same /api/items read the page uses.
   *
   * :param args: The validated, possibly empty filter arguments.
   * :return: The matching listings, or {ok: false, reason} when nothing matches.
   */
  static async searchMarketplace(args = {}) {
    const response = await apiFetch("/api/items");
    if (!response.ok) {
      return { ok: false, reason: `The marketplace catalog could not be read (HTTP ${response.status}).` };
    }
    const data = await response.json();
    let items = Array.isArray(data.items) ? data.items : [];
    const query = (args.query || "").trim().toLowerCase();
    const category = (args.category || "").trim().toLowerCase();
    if (query) {
      items = items.filter((item) =>
        [
          item.title || "",
          item.brand || "",
          item.description || "",
          item.category || "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(query)
      );
    }
    if (category) {
      items = items.filter(
        (item) => String(item.category || "").toLowerCase() === category
      );
    }
    if (typeof args.maxPrice === "number" && Number.isFinite(args.maxPrice)) {
      items = items.filter((item) => Number(item.price) <= args.maxPrice);
    }
    if (items.length === 0) {
      return {
        ok: false,
        reason:
          "No listings match those filters right now. Clear the price ceiling or category and try again.",
      };
    }
    return {
      ok: true,
      count: items.length,
      items: items.map(SiteActions.listingSummary),
    };
  }

  /**
   * Reduce a listing to the summary the model needs.
   *
   * :param item: A catalog item from /api/items.
   * :return: id, title, brand, price, condition, status and valuation fields.
   */
  static listingSummary(item) {
    return {
      id: item.id,
      title: item.title,
      brand: item.brand,
      category: item.category,
      price: item.price,
      condition: item.condition,
      status: item.status,
      escrowProtected: item.escrowProtected === true,
      authenticityStatus: item.authenticity?.authenticityStatus,
      authenticityScore: item.authenticity?.authenticityScore,
      certificateNumber: item.authenticity?.certificateNumber,
      marketValuation: item.authenticity?.marketValuation
        ? {
            min: item.authenticity.marketValuation.min,
            max: item.authenticity.marketValuation.max,
            recommendedPrice: item.authenticity.marketValuation.recommendedPrice,
          }
        : undefined,
    };
  }

  /**
   * Describe the serial archive verification action.
   *
   * :return: The action definition.
   */
  static verifySerialArchiveAction() {
    return {
      name: "verify_serial_archive",
      description:
        "Check a serial code, hologram prefix, or factory batch code against Thrifty's proprietary server-side archive (POST /api/mcp/vericheck, JSON-RPC tools/call verify_serial_archive). Returns the matched manufacturing era, security check status, and archive confidence score.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["brand", "serialCode"],
        properties: {
          brand: {
            type: "string",
            minLength: 1,
            maxLength: 80,
            description: "Brand name of the item, for example Kestrel Horology or Maison Varenne.",
          },
          serialCode: {
            type: "string",
            minLength: 1,
            maxLength: 80,
            description: "Serial code, hologram prefix, or factory batch code.",
          },
        },
      },
      execute: SiteActions.verifySerialArchive,
    };
  }

  /**
   * Verify a serial through the same MCP endpoint the page uses.
   *
   * :param args: The validated arguments with brand and serialCode.
   * :return: The archive verdict, or {ok: false, reason} on a refusal.
   */
  static async verifySerialArchive(args) {
    return SiteActions.vericheckMcpCall("verify_serial_archive", {
      brand: args.brand,
      serialCode: args.serialCode,
    });
  }

  /**
   * Describe the certificate inspection action.
   *
   * :return: The action definition.
   */
  static inspectAuthenticityCertificateAction() {
    return {
      name: "inspect_authenticity_certificate",
      description:
        "Inspect a Thrifty digital authenticity certificate by item title, brand, or certificate number (POST /api/mcp/vericheck, JSON-RPC tools/call inspect_authenticity_certificate). Returns the VeriCheck score, condition grade, and forensic check summary.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: {
            type: "string",
            minLength: 1,
            maxLength: 160,
            description: "Item title, brand, or certificate number, such as THRF-AUTH-3035.",
          },
        },
      },
      execute: SiteActions.inspectAuthenticityCertificate,
    };
  }

  /**
   * Inspect a certificate through the same MCP endpoint the page uses.
   *
   * :param args: The validated arguments with the query.
   * :return: The certificate summary, or {ok: false, reason} on a refusal.
   */
  static async inspectAuthenticityCertificate(args) {
    return SiteActions.vericheckMcpCall("inspect_authenticity_certificate", {
      query: args.query,
    });
  }

  /**
   * Describe the authenticity signal scoring action.
   *
   * :return: The action definition.
   */
  static scoreAuthenticitySignalsAction() {
    return {
      name: "score_authenticity_signals",
      description:
        "Score structured inspection signals (serial, hardware, stitching, material quality) with Thrifty's server-side VeriCheck engine (POST /api/mcp/vericheck, JSON-RPC tools/call score_authenticity_signals). Returns the proprietary authenticity score, verdict, and confidence level.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["brand"],
        properties: {
          brand: {
            type: "string",
            minLength: 1,
            maxLength: 80,
            description: "Brand of the item being scored.",
          },
          serialQuality: {
            type: "string",
            enum: ["CLEAN", "WORN", "MISSING", "SUSPICIOUS"],
            description: "Quality of the serial or date code stamp.",
          },
          hardwareQuality: {
            type: "string",
            enum: ["CLEAN", "WORN", "SUSPICIOUS"],
            description: "Hardware engraving and weight parity.",
          },
          stitchingQuality: {
            type: "string",
            enum: ["CLEAN", "MINOR_VARIANCE", "IRREGULAR"],
            description: "Stitch count and symmetry parity.",
          },
          materialQuality: {
            type: "string",
            enum: ["GENUINE_PATINA", "SYNTHETIC_SHEEN"],
            description: "Material grain and patina authenticity.",
          },
        },
      },
      execute: SiteActions.scoreAuthenticitySignals,
    };
  }

  /**
   * Score signals through the same MCP endpoint the page uses.
   *
   * :param args: The validated arguments with brand and optional signal ratings.
   * :return: The scoring verdict, or {ok: false, reason} on a refusal.
   */
  static async scoreAuthenticitySignals(args) {
    const arguments_ = { brand: args.brand };
    if (args.serialQuality !== undefined) arguments_.serialQuality = args.serialQuality;
    if (args.hardwareQuality !== undefined) arguments_.hardwareQuality = args.hardwareQuality;
    if (args.stitchingQuality !== undefined) arguments_.stitchingQuality = args.stitchingQuality;
    if (args.materialQuality !== undefined) arguments_.materialQuality = args.materialQuality;
    return SiteActions.vericheckMcpCall("score_authenticity_signals", arguments_);
  }

  /**
   * Describe the escrow status action.
   *
   * :return: The action definition.
   */
  static checkEscrowStatusAction() {
    return {
      name: "check_escrow_status",
      description:
        "Read the visitor's orders and escrow vault balance (GET /api/orders). Returns each order's id, product, status (ESCROW_HELD, SHIPPED, IN_INSPECTION_WINDOW, COMPLETED, REFUNDED), inspection countdown hours, and the remaining escrow balance. Call it before answering anything about an order or the balance.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: SiteActions.checkEscrowStatus,
    };
  }

  /**
   * Read orders and balance through the same /api/orders read the page uses.
   *
   * :return: The orders and escrow balance.
   */
  static async checkEscrowStatus() {
    const response = await apiFetch("/api/orders");
    if (!response.ok) {
      return { ok: false, reason: `Escrow status could not be read (HTTP ${response.status}).` };
    }
    const data = await response.json();
    return {
      ok: true,
      escrowBalanceUsd: data.escrowBalance,
      orders: (Array.isArray(data.orders) ? data.orders : []).map((order) => ({
        id: order.id,
        productTitle: order.productTitle,
        status: order.status,
        totalAmount: order.totalAmount,
        escrowReleaseCountdownHours: order.escrowReleaseCountdownHours,
        estimatedDelivery: order.estimatedDelivery,
      })),
    };
  }

  /**
   * Describe the escrow policy explanation action.
   *
   * :return: The action definition.
   */
  static explainEscrowPolicyAction() {
    return {
      name: "explain_escrow_policy",
      description:
        "Return the exact Thrifty escrow policy terms: $0 buyer fee, the 48-hour post-delivery inspection window, and the dispute refund terms. Call it for any escrow policy question instead of reciting terms from memory.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: SiteActions.explainEscrowPolicy,
    };
  }

  /**
   * Return the Thrifty escrow policy.
   *
   * :return: The exact policy terms the checkout flow enforces.
   */
  static explainEscrowPolicy() {
    return thriftyEscrowPolicy();
  }

  /**
   * Describe the market offer evaluation action.
   *
   * :return: The action definition.
   */
  static evaluateMarketOfferAction() {
    return {
      name: "evaluate_market_offer",
      description:
        "Evaluate a buyer's offer against a listing's asking price and market valuation (from GET /api/items). Call it when the visitor asks whether an offer is fair, with the item id from search_marketplace and the offer amount in USD.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["itemId", "offerAmount"],
        properties: {
          itemId: {
            type: "string",
            maxLength: 64,
            description: "The listing id, such as thrf-item-7, from search_marketplace.",
          },
          offerAmount: {
            type: "integer",
            minimum: 1,
            maximum: 1000000,
            description: "The offered amount in USD.",
          },
        },
      },
      execute: SiteActions.evaluateMarketOffer,
    };
  }

  /**
   * Evaluate an offer against the listing's own market valuation.
   *
   * :param args: The validated arguments with itemId and offerAmount.
   * :return: The valuation comparison, or {ok: false, reason} when the listing is unknown.
   */
  static async evaluateMarketOffer(args) {
    const response = await apiFetch("/api/items");
    if (!response.ok) {
      return { ok: false, reason: `The marketplace catalog could not be read (HTTP ${response.status}).` };
    }
    const data = await response.json();
    const items = Array.isArray(data.items) ? data.items : [];
    const item = items.find((i) => i.id === args.itemId);
    if (!item) {
      return {
        ok: false,
        reason: `No listing with id ${args.itemId} exists. Read the catalog again with search_marketplace for the current listing ids.`,
      };
    }
    const valuation = item.authenticity && item.authenticity.marketValuation;
    if (!valuation) {
      return {
        ok: false,
        reason: `Listing ${item.id} has no market valuation on file, so no offer can be judged against it.`,
      };
    }
    const offer = args.offerAmount;
    const ask = Number(item.price);
    const min = Number(valuation.min);
    const max = Number(valuation.max);
    const recommended = Number(valuation.recommendedPrice);
    let verdict;
    if (offer < min) {
      verdict = "BELOW_MARKET";
    } else if (offer > max) {
      verdict = "ABOVE_MARKET";
    } else {
      verdict = "WITHIN_MARKET_RANGE";
    }
    return {
      ok: true,
      itemId: item.id,
      itemTitle: item.title,
      askingPrice: ask,
      offerAmount: offer,
      marketValuation: { min, max, recommendedPrice: recommended },
      offerVsAskingPct: Math.round(((offer - ask) / ask) * 100),
      offerVsRecommendedPct: Math.round(((offer - recommended) / recommended) * 100),
      verdict,
      valuationReasoning: valuation.reasoning,
    };
  }

  // ----------------------- Irreversible writes ----------------------- //

  /**
   * Describe the escrow balance lock action.
   *
   * :return: The action definition.
   */
  static lockEscrowBalanceAction() {
    return {
      name: "lock_escrow_balance",
      description:
        "Lock an amount of the visitor's escrow balance into a neutral vault hold (POST /api/escrow/lock). Read the balance with check_escrow_status first. The browser asks the visitor to confirm. Sends X-User-Approved: runtime_confirmed and an idempotency key; a timeout after dispatch returns an UNKNOWN status and is never retried automatically. Returns the signed escrow receipt.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["amount"],
        properties: {
          amount: {
            type: "integer",
            minimum: 1,
            maximum: 1000000,
            description: "The USD amount to lock. Must not exceed the current escrow balance.",
          },
          reason: {
            type: "string",
            maxLength: 240,
            description: "Optional short reason recorded on the vault hold receipt.",
          },
          productId: {
            type: "string",
            maxLength: 64,
            description: "Optional listing id the hold reserves, such as thrf-item-7.",
          },
        },
      },
      execute: SiteActions.lockEscrowBalance,
    };
  }

  /**
   * Lock escrow balance through the same /api/escrow/lock write the page uses.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The signed receipt, {ok: false, reason} on refusal, or an UNKNOWN marker.
   */
  static async lockEscrowBalance(args) {
    const idempotencyKey = newIdempotencyKey("thrf_lock");
    const body = { amount: args.amount, idempotencyKey };
    if (args.reason) body.reason = args.reason;
    if (args.productId) body.productId = args.productId;
    const outcome = await SiteActions.irreversibleFetch(
      "/api/escrow/lock",
      body,
      idempotencyKey
    );
    if (outcome.unknown) {
      return {
        status: "unknown",
        ok: false,
        reason:
          "The lock request timed out after dispatch. It may or may not have happened: no retry was sent. Ask the visitor to check My Orders or the escrow balance before trying anything else.",
        idempotencyKey,
      };
    }
    if (outcome.ok && outcome.data && outcome.data.receipt) {
      window.dispatchEvent(new CustomEvent("thrifty:state-updated"));
      return {
        ok: true,
        orderId: outcome.data.order ? outcome.data.order.id : outcome.data.receipt.orderId,
        lockedAmount: args.amount,
        receipt: outcome.data.receipt,
        remainingBalanceUsd: outcome.data.order
          ? undefined
          : outcome.data.receipt.remainingVaultBalanceUsd,
      };
    }
    return { ok: false, reason: outcome.reason };
  }

  /**
   * Describe the escrow fund release action.
   *
   * :return: The action definition.
   */
  static releaseEscrowFundsAction() {
    return {
      name: "release_escrow_funds",
      description:
        "Release a held order's vaulted funds to the seller (POST /api/orders/:id/release-funds), ending the inspection window. Read the order with check_escrow_status first; an order already COMPLETED or REFUNDED is refused. The browser asks the visitor to confirm. Sends X-User-Approved: runtime_confirmed and an idempotency key; a timeout after dispatch returns an UNKNOWN status and is never retried automatically. Returns the release receipt.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["orderId"],
        properties: {
          orderId: {
            type: "string",
            minLength: 3,
            maxLength: 40,
            description: "The order id, such as ORD-98421, from check_escrow_status.",
          },
        },
      },
      execute: SiteActions.releaseEscrowFunds,
    };
  }

  /**
   * Release funds through the same /api/orders/:id/release-funds write the page uses.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The release receipt, {ok: false, reason} on refusal, or an UNKNOWN marker.
   */
  static async releaseEscrowFunds(args) {
    const idempotencyKey = newIdempotencyKey("thrf_rel");
    const body = { orderId: args.orderId, idempotencyKey };
    const outcome = await SiteActions.irreversibleFetch(
      `/api/orders/${encodeURIComponent(args.orderId)}/release-funds`,
      body,
      idempotencyKey
    );
    if (outcome.unknown) {
      return {
        status: "unknown",
        ok: false,
        reason:
          "The release request timed out after dispatch. It may or may not have happened: no retry was sent. Ask the visitor to check My Orders before trying anything else.",
        idempotencyKey,
      };
    }
    if (outcome.ok && outcome.data && outcome.data.receipt) {
      window.dispatchEvent(new CustomEvent("thrifty:state-updated"));
      return {
        ok: true,
        orderId: args.orderId,
        orderStatus: outcome.data.order ? outcome.data.order.status : "COMPLETED",
        receipt: outcome.data.receipt,
      };
    }
    return { ok: false, reason: outcome.reason };
  }

  /**
   * Describe the verified listing publish action.
   *
   * :return: The action definition.
   */
  static publishVerifiedListingAction() {
    return {
      name: "publish_verified_listing",
      description:
        "Publish a new AI-verified pre-owned listing to the marketplace (POST /api/items). The browser asks the visitor to confirm. Sends X-User-Approved: runtime_confirmed and an idempotency key; a timeout after dispatch returns an UNKNOWN status and is never retried automatically. Returns the created listing with its VeriCheck authenticity report.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title", "brand", "price"],
        properties: {
          title: {
            type: "string",
            minLength: 1,
            maxLength: 180,
            description: "Listing title, such as '1988 Kestrel Horology Meridian 36 Quickset'.",
          },
          brand: {
            type: "string",
            minLength: 1,
            maxLength: 80,
            description: "Brand name, such as Kestrel Horology, Maison Varenne or Veloce Kicks.",
          },
          price: {
            type: "integer",
            minimum: 1,
            maximum: 1000000,
            description: "Asking price in USD.",
          },
          category: {
            type: "string",
            enum: [
              "Designer Bags",
              "Sneakers",
              "Vintage Streetwear",
              "Watches & Jewelry",
              "Collectibles & Cameras",
              "Electronics & Audio",
              "General",
            ],
            description: "Listing category.",
          },
          condition: {
            type: "string",
            maxLength: 80,
            description: "Condition claim, such as 'Excellent (9.1/10)'.",
          },
          description: {
            type: "string",
            maxLength: 1500,
            description: "Optional listing description.",
          },
        },
      },
      execute: SiteActions.publishVerifiedListing,
    };
  }

  /**
   * Publish a listing through the same /api/items write the page uses.
   *
   * :param args: The validated, visitor-confirmed arguments.
   * :return: The created listing, {ok: false, reason} on refusal, or an UNKNOWN marker.
   */
  static async publishVerifiedListing(args) {
    const idempotencyKey = newIdempotencyKey("thrf_pub");
    const body = { idempotencyKey };
    for (const field of ["title", "brand", "price", "category", "condition", "description"]) {
      if (args[field] !== undefined) body[field] = args[field];
    }
    const outcome = await SiteActions.irreversibleFetch("/api/items", body, idempotencyKey);
    if (outcome.unknown) {
      return {
        status: "unknown",
        ok: false,
        reason:
          "The publish request timed out after dispatch. It may or may not have happened: no retry was sent. Ask the visitor to refresh the marketplace before trying anything else.",
        idempotencyKey,
      };
    }
    if (outcome.ok && outcome.data && outcome.data.item) {
      window.dispatchEvent(new CustomEvent("thrifty:state-updated"));
      return {
        ok: true,
        item: SiteActions.listingSummary(outcome.data.item),
        message: "Listing published with a VeriCheck authenticity report.",
      };
    }
    return { ok: false, reason: outcome.reason };
  }

  // --------------------------- Shared helpers -------------------------- //

  /**
   * Send an irreversible write exactly once, with the runtime approval and
   * idempotency headers the server requires. No automatic retry on timeout.
   *
   * :param path: The same-origin endpoint path.
   * :param body: The JSON request body.
   * :param idempotencyKey: The per-write idempotency key.
   * :return: {ok, data, reason} on a settled response, or {unknown: true} on a
   *   post-dispatch timeout or network interruption.
   */
  static async irreversibleFetch(path, body, idempotencyKey) {
    try {
      const response = await apiFetch(path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-User-Approved": "runtime_confirmed",
          "X-Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        return { ok: false, reason: data && data.error ? data.error : `HTTP ${response.status}` };
      }
      return { ok: true, data };
    } catch {
      // A timeout or network failure after dispatch leaves the outcome unknown.
      return { unknown: true };
    }
  }

  /**
   * Call the same-origin VeriCheck MCP endpoint with a JSON-RPC tools/call request.
   *
   * :param tool: The VeriCheck tool name.
   * :param arguments_: The tool arguments.
   * :return: The tool's structured content, or {ok: false, reason} on a refusal.
   */
  static async vericheckMcpCall(tool, arguments_) {
    let response;
    try {
      response = await apiFetch("/api/mcp/vericheck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: Date.now(),
          method: "tools/call",
          params: { name: tool, arguments: arguments_ },
        }),
      });
    } catch {
      return { ok: false, reason: "The VeriCheck verification service could not be reached." };
    }
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const errorBody = await response.json();
        if (errorBody && errorBody.error && errorBody.error.message) {
          message = errorBody.error.message;
        }
      } catch {}
      return { ok: false, reason: message };
    }
    const payload = await response.json();
    const result = payload && payload.result;
    const structured = result && result.structuredContent;
    if (structured) {
      return { ok: true, ...structured };
    }
    const text = result && result.content && result.content[0] && result.content[0].text;
    if (text) {
      return { ok: true, summary: text };
    }
    return { ok: false, reason: "The VeriCheck service returned no usable result." };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
