import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  STATIC_AGENT_NETWORK,
  serializeNetworkToHocon,
  buildAgentManifest,
  buildLinksManifest,
} from './agentNetwork.ts';
import {
  PEER_ATELIER_NETWORK,
  PEER_ARCHIVE_RECORDS,
  buildPeerManifest,
  executePeerSpecialistChecklist,
  serializePeerNetworkToHocon,
} from './peerNetwork.ts';
import {
  VERICHECK_MCP_TOOLS,
  verifySerialInProprietaryArchive,
  inspectCatalogCertificateProprietary,
  scoreProprietaryAuthenticitySignals,
  validateScoreSignalsInput,
} from './vericheckEngine.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
// Backend listens on PORT behind the reverse proxy.
const PORT = Number(process.env.PORT || 3000);

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true, limit: '4mb' }));

// Fail closed on malformed JSON bodies
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    return res.status(400).json({ error: 'Malformed JSON request payload.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload exceeds maximum allowed size.' });
  }
  next(err);
});

const ALLOWED_CORS_HEADERS =
  'Content-Type, Authorization, X-Requested-With, X-Idempotency-Key, X-User-Approved, X-Simulate-Timeout';

// Public CORS middleware for published discovery specs & catalog/MCP read endpoints
function publicCorsMiddleware(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', ALLOWED_CORS_HEADERS);
  res.setHeader('Access-Control-Expose-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
}

function isAllowedSameSiteOrigin(originHeader: string, req: Request): boolean {
  try {
    const parsedOrigin = new URL(originHeader);
    if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
      return false;
    }
    const requestHost = req.get('x-forwarded-host') || req.get('host') || '';
    if (requestHost && parsedOrigin.host === requestHost) {
      return true;
    }
    if (process.env.APP_URL) {
      const appOrigin = new URL(process.env.APP_URL).origin;
      if (parsedOrigin.origin === appOrigin) return true;
    }
    if (
      parsedOrigin.hostname === 'localhost' ||
      parsedOrigin.hostname === '127.0.0.1'
    ) {
      return parsedOrigin.port === String(PORT) || parsedOrigin.port === '';
    }
    return false;
  } catch {
    return false;
  }
}

// Restricted CORS middleware for state-mutating and private-context API routes (never wildcard *)
function restrictedApiCorsMiddleware(req: Request, res: Response, next: NextFunction) {
  const originHeader = req.get('origin');
  res.setHeader('Vary', 'Origin');
  if (originHeader) {
    if (!isAllowedSameSiteOrigin(originHeader, req)) {
      return res.status(403).json({
        error: 'Cross-origin access to this protected API endpoint is denied.',
      });
    }
    res.setHeader('Access-Control-Allow-Origin', originHeader);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', ALLOWED_CORS_HEADERS);
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
}

const PEER_PORT = Number(process.env.PEER_PORT || 3001);
const PEER_LOCAL_ORIGIN =
  process.env.PEER_ORIGIN || `http://127.0.0.1:${PEER_PORT}`;

app.use(
  [
    '/agent-manifest.json',
    '/.well-known',
    '/thrifty.network.json',
    '/thrifty.hocon',
    '/agent-mcp.json',
    '/bridge',
    '/runtime',
    '/site-actions.js',
    '/site.js',
    '/assistant.css',
    '/links.json',
    '/agent-network.json',
    '/agent-network.hocon',
    '/agent-network.conf',
    '/api/agent-network',
    '/api/mcp/vericheck',
    '/api/peer-gateway',
  ],
  publicCorsMiddleware
);

app.use('/api/items', (req: Request, res: Response, next: NextFunction) => {
  if (req.method === 'GET' || req.method === 'OPTIONS') {
    return publicCorsMiddleware(req, res, next);
  }
  return restrictedApiCorsMiddleware(req, res, next);
});

app.use('/api/escrow/receipts', publicCorsMiddleware);

app.use(
  [
    '/api/verify-item',
    '/api/escrow/balance',
    '/api/escrow/lock',
    '/api/orders',
    '/api/negotiate-assistant',
    '/api/llm',
  ],
  restrictedApiCorsMiddleware
);
app.use(['/api/auth', '/api/admin'], restrictedApiCorsMiddleware);

// Validation helpers for server routes
const DEFAULT_FALLBACK_LISTING_IMAGE =
  '/images/watch-vintage.jpg';
const DEFAULT_FALLBACK_SELLER_AVATAR =
  '/images/avatar-1.jpg';
const ALLOWED_CATEGORIES = new Set([
  'Designer Bags',
  'Sneakers',
  'Vintage Streetwear',
  'Watches & Jewelry',
  'Collectibles & Cameras',
  'Electronics & Audio',
  'Vintage Books',
  'Designer Clothes',
  'Toys',
  'Shoes',
  'General',
]);
const ALLOWED_LLM_MODELS = new Set(['gemini-3.8-flash', 'gemini-2.5-flash']);
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const ALLOWED_PAYMENT_METHODS = new Set(['CARD', 'APPLE_PAY', 'WALLET']);
const ALLOWED_COURIER_SPEEDS = new Set(['STANDARD', 'EXPRESS']);
const PRIVATE_SLY_DATA_KEYS = [
  'shippingAddress',
  'walletBalance',
  'walletAccountLast4',
  'buyerEmail',
  'buyerPhone',
  'sly_data',
];
const SAFE_DATA_IMAGE_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

function boundedString(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) return null;
  return trimmed;
}

function optionalBoundedString(raw: unknown, maxLen: number, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function parsePositiveAmount(raw: unknown, max = 1_000_000): number | null {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num > max) return null;
  return Math.round(num);
}

function isSafeImageReference(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 3_500_000) return false;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/images/')) {
    return !trimmed.includes('..');
  }
  if (trimmed.startsWith('https://')) {
    try {
      return new URL(trimmed).protocol === 'https:';
    } catch {
      return false;
    }
  }
  return SAFE_DATA_IMAGE_RE.test(trimmed);
}

function validateIdempotencyKeyValue(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^[A-Za-z0-9_.:-]{4,128}$/.test(trimmed)) return null;
  return trimmed;
}

function resolveHttpsBaseUrl(req: Request): string {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/+$/, '');
  }
  const forwardedHost = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
  const isLocal = forwardedHost.startsWith('localhost') || forwardedHost.startsWith('127.0.0.1');
  const proto = isLocal
    ? req.get('x-forwarded-proto') || req.protocol || 'http'
    : 'https';
  return `${proto}://${forwardedHost}`;
}

// Published static multi-agent discovery & network definition routes (HTTPS + CORS).
// /agent-manifest.json and /.well-known/* are now served as real generated files from
// public/ (dev) and dist/ (prod) by the static middleware, with publicCorsMiddleware above.
app.get(['/links.json', '/.well-known/links.json'], (req: Request, res: Response) => {
  const baseUrl = resolveHttpsBaseUrl(req);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.json(buildLinksManifest(baseUrl, PEER_LOCAL_ORIGIN));
});

app.get('/agent-network.json', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.json(STATIC_AGENT_NETWORK);
});

app.get(['/agent-network.hocon', '/agent-network.conf'], (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/hocon; charset=utf-8');
  res.send(serializeNetworkToHocon(STATIC_AGENT_NETWORK));
});

app.get('/api/agent-network', (req: Request, res: Response) => {
  const baseUrl = resolveHttpsBaseUrl(req);
  res.json({
    manifest: buildAgentManifest(baseUrl),
    linksJson: buildLinksManifest(baseUrl, PEER_LOCAL_ORIGIN),
    networkJson: STATIC_AGENT_NETWORK,
    networkHocon: serializeNetworkToHocon(STATIC_AGENT_NETWORK),
  });
});

// Pinned bridge solely to the container's local second-origin peer server (port 3001)
// when HTTPS preview sandboxes block direct http://127.0.0.1:3001 fetches.
// Uses a strict allow-list of static resource names — never user-supplied URLs.
const PINNED_PEER_RESOURCES = new Set([
  'agent-manifest.json',
  'agent-network.json',
  'agent-network.hocon',
  'peer-archives',
  'verify-checklist',
]);

app.all('/api/peer-gateway/atelier_provenance/:resource', async (req: Request, res: Response) => {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed for pinned peer gateway.' });
  }
  const resource = String(req.params.resource || '');
  if (!PINNED_PEER_RESOURCES.has(resource)) {
    return res.status(404).json({ error: 'Unknown pinned peer resource' });
  }
  if (req.method === 'POST' && req.body && typeof req.body === 'object') {
    for (const privKey of PRIVATE_SLY_DATA_KEYS) {
      if (privKey in req.body) {
        return res.status(400).json({
          error: `Cross-origin sly_data firewall rejected private field "${privKey}" before gateway dispatch.`,
        });
      }
    }
  }
  const targetPath =
    resource === 'peer-archives'
      ? '/api/peer-archives'
      : resource === 'verify-checklist'
      ? '/api/verify-checklist'
      : `/${resource}`;
  try {
    const upstream = await fetch(`${PEER_LOCAL_ORIGIN}${targetPath}`, {
      method: req.method === 'POST' ? 'POST' : 'GET',
      signal: AbortSignal.timeout(5000),
      headers: req.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: req.method === 'POST' ? JSON.stringify(req.body || {}) : undefined,
    });
    const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
    const bodyText = await upstream.text();
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Peer-Origin', PEER_LOCAL_ORIGIN);
    res.status(upstream.status).send(bodyText);
  } catch {
    res.status(502).json({
      error: 'Failed to reach second-origin peer server within timeout.',
    });
  }
});

// Shared Gemini client setup
let genAI: GoogleGenAI | null = null;
if (process.env.GEMINI_API_KEY) {
  genAI = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Initial Seed Listings for Thrifty
export interface InspectionCheck {
  aspect: string;
  status: 'PASSED' | 'WARNING' | 'FAILED';
  notes: string;
}

export interface AuthenticityReport {
  certificateNumber: string;
  authenticityStatus: 'AUTHENTIC' | 'LIKELY_AUTHENTIC' | 'SUSPICIOUS_REPLICA' | 'INCONCLUSIVE';
  authenticityScore: number;
  conditionGrade: string;
  conditionScore: number;
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  identifiedModel: string;
  inspectionChecks: InspectionCheck[];
  keyObservations: string[];
  riskAlerts: string[];
  marketValuation: {
    min: number;
    max: number;
    recommendedPrice: number;
    reasoning: string;
  };
  verifiedAt: string;
}

export interface ProductItem {
  id: string;
  title: string;
  brand: string;
  category: string;
  sellerUserId?: string;
  sellerAccountStatus?: 'ACTIVE' | 'FLAGGED' | 'BANNED';
  targetAudience?: string[];
  bestForTag?: string;
  variantDetails?: Record<string, string>;
  price: number;
  originalRetailPrice: number;
  condition: string;
  size?: string;
  description: string;
  images: string[];
  seller: {
    id: string;
    name: string;
    avatar: string;
    rating: number;
    salesCount: number;
    verified: boolean;
    memberSince: string;
    responseTime: string;
  };
  authenticity: AuthenticityReport;
  escrowProtected: boolean;
  status: 'AVAILABLE' | 'IN_ESCROW' | 'SOLD';
  createdAt: string;
  views: number;
  likes: number;
}

export interface OrderItem {
  id: string;
  productId: string;
  productTitle: string;
  productImage: string;
  brand: string;
  price: number;
  escrowFee: number;
  shippingFee: number;
  totalAmount: number;
  buyerName: string;
  shippingAddress: string;
  trackingNumber: string;
  status: 'ESCROW_HELD' | 'SHIPPED' | 'IN_INSPECTION_WINDOW' | 'COMPLETED' | 'REFUNDED';
  purchasedAt: string;
  estimatedDelivery: string;
  escrowReleaseCountdownHours: number;
  escrowReceipt?: any;
}

// Auditable SHA-256 Escrow Receipts Store & Integrity Hasher (bounded)
const MAX_LEDGER_ENTRIES = 500;
const escrowReceiptsStore = new Map<string, any>();

function setBoundedMapEntry(map: Map<string, any>, key: string, value: any) {
  if (map.size >= MAX_LEDGER_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}

function computeReceiptHash(unsignedReceipt: Record<string, any>): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(unsignedReceipt))
    .digest('hex');
}

function buildAuditableEscrowReceipt(params: {
  orderId: string;
  actionId: 'lock_escrow_balance' | 'release_escrow_funds';
  idempotencyKey: string;
  amountUsd: number;
  remainingVaultBalanceUsd: number;
  negotiationPolicyProof?: any;
  peerVerificationAttested?: any;
}) {
  const unsigned = {
    receiptId: `THRF-RCPT-${crypto.randomInt(10000, 99999)}`,
    orderId: params.orderId,
    actionId: params.actionId,
    idempotencyKey: params.idempotencyKey || `thrf_srv_${Date.now()}`,
    specExtensionId: 'auditable_escrow_settlement',
    issuedAt: new Date().toISOString(),
    amountUsd: params.amountUsd,
    escrowFeeUsd: 0,
    remainingVaultBalanceUsd: params.remainingVaultBalanceUsd,
    approvalProof: {
      confirmationOwner: 'browser_runtime',
      userApprovedHeader: 'runtime_confirmed',
    },
    ...(params.negotiationPolicyProof
      ? { negotiationPolicyProof: params.negotiationPolicyProof }
      : {}),
    ...(params.peerVerificationAttested
      ? { peerVerificationAttested: params.peerVerificationAttested }
      : {}),
  };

  const payloadHash = computeReceiptHash(unsigned);
  const receipt = {
    ...unsigned,
    payloadHash,
    verificationStatus: 'VERIFIED_SHA256',
  };
  setBoundedMapEntry(escrowReceiptsStore, receipt.receiptId, receipt);
  return receipt;
}

function createCategorySeedItem(item: {
  id: string;
  title: string;
  brand: string;
  category: string;
  price: number;
  condition: string;
  description: string;
  image: string;
  targetAudience: string[];
  bestForTag: string;
  variantDetails: Record<string, string>;
  authenticityScore: number;
  createdAt: string;
}): ProductItem {
  return {
    id: item.id,
    title: item.title,
    brand: item.brand,
    category: item.category,
    targetAudience: item.targetAudience,
    bestForTag: item.bestForTag,
    variantDetails: item.variantDetails,
    price: item.price,
    originalRetailPrice: Math.round(item.price * 1.6),
    condition: item.condition,
    description: item.description,
    images: [item.image],
    seller: {
      id: `seller-${item.id}`,
      name: 'Thrifty Archive Finds',
      avatar: '/images/avatar-1.jpg',
      rating: 4.94,
      salesCount: 48,
      verified: true,
      memberSince: 'Aug 2023',
      responseTime: '< 30 mins',
    },
    authenticity: {
      certificateNumber: `THRF-AUTH-${item.id.toUpperCase()}`,
      authenticityStatus: 'AUTHENTIC',
      authenticityScore: item.authenticityScore,
      conditionGrade: item.condition,
      conditionScore: 8.8,
      confidenceLevel: 'HIGH',
      identifiedModel: item.title,
      inspectionChecks: [
        {
          aspect: 'Materials, construction, and identifying details',
          status: 'PASSED',
          notes: `Listing details and visible condition markers for ${item.brand} were reviewed.`,
        },
      ],
      keyObservations: ['Condition and edition details are reflected in the listing.'],
      riskAlerts: [],
      marketValuation: {
        min: Math.round(item.price * 0.9),
        max: Math.round(item.price * 1.1),
        recommendedPrice: item.price,
        reasoning: 'Suggested from the item condition and comparable pre-loved listings.',
      },
      verifiedAt: item.createdAt.slice(0, 10),
    },
    escrowProtected: true,
    status: 'AVAILABLE',
    createdAt: item.createdAt,
    views: 180,
    likes: 22,
  };
}

const CATEGORY_SEED_ITEMS: ProductItem[] = [
  createCategorySeedItem({
    id: 'thrf-vintage-book-1',
    title: 'The Glass Orchard: 1952 Illustrated First Edition',
    brand: 'Alder & Press',
    category: 'Vintage Books',
    price: 145,
    condition: 'Very Good',
    description: 'A carefully kept illustrated first edition with an intact dust jacket and light shelf wear.',
    image: '/images/books-vintage.jpg',
    targetAudience: ['Book collectors', 'Readers', 'Gift shoppers'],
    bestForTag: 'Illustrated first editions',
    variantDetails: { Edition: 'First edition', Year: '1952', Format: 'Hardcover' },
    authenticityScore: 97,
    createdAt: '2026-12-18T10:00:00Z',
  }),
  createCategorySeedItem({
    id: 'thrf-designer-clothes-1',
    title: 'Maison Varenne Tailored Wool Coat',
    brand: 'Maison Varenne',
    category: 'Designer Clothes',
    price: 620,
    condition: 'Excellent',
    description: 'A structured charcoal wool coat with a clean lining, spare buttons, and subtle signs of careful wear.',
    image: '/images/coat-gray.jpg',
    targetAudience: ['Style seekers', 'Vintage fashion collectors', 'Gift shoppers'],
    bestForTag: 'Timeless cold-weather layers',
    variantDetails: { Size: 'EU 38', Color: 'Charcoal', Material: 'Wool blend' },
    authenticityScore: 96,
    createdAt: '2026-12-19T10:00:00Z',
  }),
  createCategorySeedItem({
    id: 'thrf-toy-1',
    title: 'TinCraft Workshop Wind-Up Woodland Train',
    brand: 'TinCraft Workshop',
    category: 'Toys',
    price: 88,
    condition: 'Good',
    description: 'A colorful wind-up tin train with a working key and gentle age-related patina. Intended as a collectible display piece.',
    image: '/images/toy-train.jpg',
    targetAudience: ['Toy collectors', 'Gift shoppers', 'Families'],
    bestForTag: 'Retro display and collecting',
    variantDetails: { Type: 'Wind-up train', Material: 'Tin', Age: 'Collectible; display recommended' },
    authenticityScore: 95,
    createdAt: '2026-12-20T10:00:00Z',
  }),
  createCategorySeedItem({
    id: 'thrf-shoes-1',
    title: 'Veloce Kicks Everyday Court Shoes',
    brand: 'Veloce Kicks',
    category: 'Shoes',
    price: 112,
    condition: 'Near Mint',
    description: 'Lightly worn low-profile court shoes with clean uppers, cushioned insoles, and spare laces.',
    image: '/images/sneakers-casual.jpg',
    targetAudience: ['Everyday wear', 'Shoe collectors', 'Gift shoppers'],
    bestForTag: 'Comfortable daily wear',
    variantDetails: { Size: 'US 9 / EU 42', Color: 'Soft rose', Fit: 'Unisex' },
    authenticityScore: 97,
    createdAt: '2026-12-21T10:00:00Z',
  }),
];

// In-memory listings
let marketplaceItems: ProductItem[] = [
  ...CATEGORY_SEED_ITEMS,
  {
    id: 'thrf-item-7',
    title: '1988 Vintage Kestrel Horology Meridian 36 Quickset (Caliber 3035)',
    brand: 'Kestrel Horology',
    category: 'Watches & Jewelry',
    price: 3180,
    originalRetailPrice: 6850,
    condition: 'Excellent (9.1/10)',
    size: '36mm Case / 19cm Jubilee',
    description:
      'Classic 1988 R-serial Kestrel Horology Meridian 36 ref. 16014 with 18k white gold fluted bezel, silver sunburst tritium dial, and quickset Caliber 3035 automatic movement. Serviced and pressure-tested; ready for independent horology peer verification and policy-bound negotiation.',
    images: ['/images/watch-vintage.jpg'],
    seller: {
      id: 'seller-watch-1',
      name: 'Geneva Vault Curations',
      avatar:
        '/images/avatar-1.jpg',
      rating: 4.98,
      salesCount: 64,
      verified: true,
      memberSince: 'May 2022',
      responseTime: '< 10 mins',
    },
    authenticity: {
      certificateNumber: 'THRF-AUTH-3035-KESTR',
      authenticityStatus: 'AUTHENTIC',
      authenticityScore: 98,
      conditionGrade: 'Excellent (9.1/10)',
      conditionScore: 9.1,
      confidenceLevel: 'HIGH',
      identifiedModel: 'Kestrel Horology Meridian 36 Automatic Ref. 16014 (R-Serial, Cal. 3035)',
      inspectionChecks: [
        {
          aspect: 'Caliber 3035 Beat Rate & Free-Sprung Balance',
          status: 'PASSED',
          notes: '28,800 vph amplitude verified at 292 deg with +1.8s/day variance.',
        },
        {
          aspect: '18K Fluted Bezel & Silver Sunburst Tritium Dial',
          status: 'PASSED',
          notes: 'Sharp white gold bezel facets; original T SWISS MADE T dial plots intact.',
        },
        {
          aspect: 'Between-Lug Reference 16014 & R-Serial',
          status: 'PASSED',
          notes: 'Deep serifed stamping consistent with 1988 Kestrel Horology Geneva manufacture.',
        },
        {
          aspect: '62510H Jubilee Bracelet & Clasp Code M4',
          status: 'PASSED',
          notes: 'Minimal bracelet stretch and period-matched clasp date stamp.',
        },
      ],
      keyObservations: [
        'Quickset date snaps crisply at midnight without drag',
        'Original chamfers visible across all four case lugs',
      ],
      riskAlerts: [],
      marketValuation: {
        min: 2850,
        max: 3450,
        recommendedPrice: 3180,
        reasoning:
          'Quickset ref. 16014 steel/white-gold Meridian 36 watches with intact tritium dials trade strongly between $2,850 and $3,450.',
      },
      verifiedAt: '2026-12-10',
    },
    escrowProtected: true,
    status: 'AVAILABLE',
    createdAt: '2026-12-10T11:00:00Z',
    views: 542,
    likes: 61,
  },
  {
    id: 'thrf-item-1',
    title: 'Vintage 1994 Maison Varenne Classic Medium Double Flap Bag (Black Quill Leather)',
    brand: 'Maison Varenne',
    category: 'Designer Bags',
    price: 4850,
    originalRetailPrice: 10200,
    condition: 'Excellent (8.9/10)',
    description: 'Authentic vintage Maison Varenne classic double flap in durable black quill-grain leather with 24k gold-plated hardware. Minor hairline scratches on the turnlock. Clean burgundy leather interior with visible 7-digit serial hologram.',
    images: [
      '/images/bag-black.jpg',
      '/images/bag-brown.jpg',
      '/images/bag-group.jpg'
    ],
    seller: {
      id: 'seller-1',
      name: 'Elena Rostova',
      avatar: '/images/avatar-2.jpg',
      rating: 4.96,
      salesCount: 87,
      verified: true,
      memberSince: 'Mar 2023',
      responseTime: '< 15 mins'
    },
    authenticity: {
      certificateNumber: 'THRF-AUTH-9021-VARENN',
      authenticityStatus: 'AUTHENTIC',
      authenticityScore: 98,
      conditionGrade: 'Excellent (8.9/10)',
      conditionScore: 8.9,
      confidenceLevel: 'HIGH',
      identifiedModel: 'Maison Varenne Classic Medium Double Flap 1994-1996 Series',
      inspectionChecks: [
        { aspect: '24K Gold CC Turnlock & Backplate Screws', status: 'PASSED', notes: 'Flathead screws authentic to mid-90s production. Deep 24K hallmark stamp present.' },
        { aspect: 'Diamond Quilt Stitching Alignment', status: 'PASSED', notes: 'Stitch count is precisely 10-11 stitches per diamond edge; back pocket aligns seamlessly.' },
        { aspect: 'Serial Hologram Sticker (3XXXXXX)', status: 'PASSED', notes: 'Correct gold speckles with serif font matching 1994 vintage registry.' },
        { aspect: 'Caviar Leather Grain & Patina', status: 'PASSED', notes: 'Original pebble grain retains firm structure; gentle softening at base.' }
      ],
      keyObservations: [
        'Hardware retains rich vintage 24k gold plating',
        'Stitching density matches archival Maison Varenne manufacture guidelines',
        'Hologram sticker intact with matching authenticity card serial'
      ],
      riskAlerts: [],
      marketValuation: {
        min: 4400,
        max: 5300,
        recommendedPrice: 4850,
        reasoning: 'Pre-owned vintage caviar flap bags maintain steady secondary appreciation (+12% YoY).'
      },
      verifiedAt: '2026-11-02'
    },
    escrowProtected: true,
    status: 'AVAILABLE',
    createdAt: '2026-11-02T10:30:00Z',
    views: 412,
    likes: 38
  },
  {
    id: 'thrf-item-2',
    title: 'Veloce Kicks Veloce 1 Retro Low OG "Reverse Mocha" (Factory Collab Edition)',
    brand: 'Veloce Kicks',
    category: 'Sneakers',
    price: 920,
    originalRetailPrice: 150,
    condition: 'Near Mint (9.4/10)',
    size: 'US 10.5 / EU 44.5',
    description: 'Worn twice carefully with sole shields. Comes with complete original packaging: special box, pink/brown/sail wax laces, and factory shoe trees. AI inspected for heel counter placement, suede movement, and factory collab inner print.',
    images: [
      '/images/sneakers-casual.jpg',
      '/images/sneakers-white.jpg'
    ],
    seller: {
      id: 'seller-2',
      name: 'Marcus Kicks',
      avatar: '/images/avatar-3.jpg',
      rating: 4.92,
      salesCount: 142,
      verified: true,
      memberSince: 'Jan 2022',
      responseTime: '< 5 mins'
    },
    authenticity: {
      certificateNumber: 'THRF-AUTH-5542-VELOCE',
      authenticityStatus: 'AUTHENTIC',
      authenticityScore: 97,
      conditionGrade: 'Near Mint (9.4/10)',
      conditionScore: 9.4,
      confidenceLevel: 'HIGH',
      identifiedModel: 'Veloce Kicks Veloce 1 Retro Low OG SP Factory Collab Reverse Mocha (VL1-162)',
      inspectionChecks: [
        { aspect: 'Reverse Sail Swoosh Shape & Stitch Cut', status: 'PASSED', notes: 'Proper 3D sunken stitching into nubuck upper; reverse tip point accurate.' },
        { aspect: 'Nubuck Suede Color & Dynamic Nap', status: 'PASSED', notes: 'Correct light-dependent dynamic suede nap active with finger brush.' },
        { aspect: 'Factory Collab Face Embroidery & Medial 3M', status: 'PASSED', notes: 'Clean thread tension without messy connecting embroidery threads.' },
        { aspect: 'Inner Size Label & UPC Barcode Spacing', status: 'PASSED', notes: 'Font kerning matches authentic Veloce Kicks factory production batch.' }
      ],
      keyObservations: [
        'Outsole stars 100% crisp with zero drag wear',
        'Insole factory collab logo printing is sharp without bubbling'
      ],
      riskAlerts: [],
      marketValuation: {
        min: 880,
        max: 980,
        recommendedPrice: 920,
        reasoning: 'Stable collector demand for deadstock and near-mint sizes 10-11.'
      },
      verifiedAt: '2026-11-04'
    },
    escrowProtected: true,
    status: 'AVAILABLE',
    createdAt: '2026-11-04T14:15:00Z',
    views: 689,
    likes: 74
  },
  {
    id: 'thrf-item-3',
    title: '1970s Vintage NordOptik M4 35mm Rangefinder Film Camera Body',
    brand: 'NordOptik',
    category: 'Collectibles & Cameras',
    price: 1650,
    originalRetailPrice: 3200,
    condition: 'Very Good (8.2/10)',
    description: 'Authentic Wetzlar Germany manufacture. Shutter speeds tested accurate across all settings (1s - 1/1000s). Clear, contrasty rangefinder patch with zero haze or fungus. Clean vulcanite grip.',
    images: [
      '/images/camera-film.jpg',
      '/images/camera-film-detail.jpg'
    ],
    seller: {
      id: 'seller-3',
      name: 'Felix Chen',
      avatar: '/images/avatar-1.jpg',
      rating: 5.0,
      salesCount: 39,
      verified: true,
      memberSince: 'Aug 2021',
      responseTime: '< 30 mins'
    },
    authenticity: {
      certificateNumber: 'THRF-AUTH-1188-NORDOP',
      authenticityStatus: 'AUTHENTIC',
      authenticityScore: 99,
      conditionGrade: 'Very Good (8.2/10)',
      conditionScore: 8.2,
      confidenceLevel: 'HIGH',
      identifiedModel: 'NordOptik M4 Chrome Rangefinder (Serial: 125XXXX, Solingen, 1970)',
      inspectionChecks: [
        { aspect: 'Top Plate NordOptik Script & Serial Engraving', status: 'PASSED', notes: 'Pantograph engraving with distinct sharp chisel edges; not laser etched.' },
        { aspect: 'Shutter Curtain Tension & Fabric', status: 'PASSED', notes: 'Original silk cloth curtains intact; no pinholes or dry rotting.' },
        { aspect: 'Original Vulcanite Body Covering', status: 'PASSED', notes: '97% intact vulcanite with slight hairline seam near bottom latch.' }
      ],
      keyObservations: [
        'Mechanical rangefinder alignment verified at infinity',
        'Original L-seal wax still partially visible on top screw'
      ],
      riskAlerts: [],
      marketValuation: {
        min: 1500,
        max: 1800,
        recommendedPrice: 1650,
        reasoning: 'High demand among film photographers for fully operational mechanical bodies.'
      },
      verifiedAt: '2026-11-05'
    },
    escrowProtected: true,
    status: 'AVAILABLE',
    createdAt: '2026-11-05T09:00:00Z',
    views: 330,
    likes: 29
  },
  {
    id: 'thrf-item-4',
    title: 'Vintage 1990s Millwright Goods J97 Utility Jacket (Moss Green)',
    brand: 'Millwright Goods',
    category: 'Vintage Streetwear',
    price: 380,
    originalRetailPrice: 140,
    condition: 'Good (7.6/10 Vintage Fade)',
    size: 'Men Large',
    description: 'Original Made in USA J97 MOS jacket with blanket lining and corduroy collar. Authentic natural fade and honeycombs at sleeves from 25+ years of gentle wear. Heavy brass YKK zipper.',
    images: [
      '/images/jacket-vintage.jpg'
    ],
    seller: {
      id: 'seller-4',
      name: 'Vintage Archives Co.',
      avatar: '/images/avatar-4.jpg',
      rating: 4.88,
      salesCount: 310,
      verified: true,
      memberSince: 'Feb 2020',
      responseTime: '< 1 hour'
    },
    authenticity: {
      certificateNumber: 'THRF-AUTH-3321-CARH',
      authenticityStatus: 'AUTHENTIC',
      authenticityScore: 95,
      conditionGrade: 'Good Vintage Patina (7.6/10)',
      conditionScore: 7.6,
      confidenceLevel: 'HIGH',
      identifiedModel: 'Millwright Goods USA-Made J97 Utility Jacket Moss Green (1998 production)',
      inspectionChecks: [
        { aspect: 'Chest Leatherette Patch & Stitching', status: 'PASSED', notes: 'Embossed logo with true 90s Millwright Goods stitched wave and vintage thread color.' },
        { aspect: 'Inner Tag Code & Union Made Stamp', status: 'PASSED', notes: 'Authentic RN 14806 and union label verified.' },
        { aspect: 'Heavyweight Cotton Duck & Blanket Lining', status: 'PASSED', notes: '12oz firm-hand canvas with acrylic-polyester striped blanket.' }
      ],
      keyObservations: [
        'Natural workwear distress gives unique archive collector appeal',
        'Zero tears in pocket lining or cuff fraying'
      ],
      riskAlerts: [],
      marketValuation: {
        min: 340,
        max: 420,
        recommendedPrice: 380,
        reasoning: 'USA-made J97 Utility jackets in Moss Green command premium resale values.'
      },
      verifiedAt: '2026-11-06'
    },
    escrowProtected: true,
    status: 'AVAILABLE',
    createdAt: '2026-11-06T18:40:00Z',
    views: 520,
    likes: 62
  },
  {
    id: 'thrf-item-5',
    title: 'Aether Audio Vela ANC Wireless Noise-Cancelling Headphones (Silver)',
    brand: 'Aether Audio',
    category: 'Electronics & Audio',
    price: 240,
    originalRetailPrice: 399,
    condition: 'Near Mint (9.2/10)',
    description: 'Used for occasional remote meetings. Battery health tested at 98% capacity. Comes with original hard magnetic case, 3.5mm cable, and USB-C cord. Firmware updated to latest version.',
    images: [
      '/images/headphones.jpg'
    ],
    seller: {
      id: 'seller-5',
      name: 'David Miller',
      avatar: '/images/avatar-5.jpg',
      rating: 4.95,
      salesCount: 22,
      verified: true,
      memberSince: 'May 2024',
      responseTime: '< 10 mins'
    },
    authenticity: {
      certificateNumber: 'THRF-AUTH-7719-AETHER',
      authenticityStatus: 'AUTHENTIC',
      authenticityScore: 96,
      conditionGrade: 'Near Mint (9.2/10)',
      conditionScore: 9.2,
      confidenceLevel: 'HIGH',
      identifiedModel: 'Aether Audio Vela ANC Noise Canceling Headphones (Silver)',
      inspectionChecks: [
        { aspect: 'Headband Slider Tension & Frictionless Pivot', status: 'PASSED', notes: 'Smooth stepless slider authentic to Aether Audio Vela ANC; no rattling.' },
        { aspect: 'Microphone Grille Mesh & Serial Laser Etch', status: 'PASSED', notes: 'Laser-etched serial in inner headband corresponds to genuine Aether Audio database.' },
        { aspect: 'Synthetic Soft-Fit Leather Cushioning', status: 'PASSED', notes: 'Zero peeling, plush rebound memory foam intact.' }
      ],
      keyObservations: [
        'ANC and Transparency mode microphones operate without hiss',
        'Includes original packaging accessories'
      ],
      riskAlerts: [],
      marketValuation: {
        min: 220,
        max: 270,
        recommendedPrice: 240,
        reasoning: 'Consistently strong resale demand in the $230-$260 tier for pristine condition.'
      },
      verifiedAt: '2026-11-06'
    },
    escrowProtected: true,
    status: 'AVAILABLE',
    createdAt: '2026-11-06T12:00:00Z',
    views: 290,
    likes: 19
  },
  {
    id: 'thrf-item-6',
    title: 'Solis Atelier Twin-S Laurel Leather Belt (Smooth Black, 85cm / 34in)',
    brand: 'Solis Atelier',
    category: 'Watches & Jewelry',
    price: 310,
    originalRetailPrice: 520,
    condition: 'Excellent (8.7/10)',
    description: 'Purchased at Solis Atelier flagship in Rome. Polished silver palladium buckle with twin-S laurel motif. Full grain black calfskin leather with neat edge beveling and 5 pristine punch holes.',
    images: [
      '/images/belt-leather.jpg'
    ],
    seller: {
      id: 'seller-1',
      name: 'Elena Rostova',
      avatar: '/images/avatar-2.jpg',
      rating: 4.96,
      salesCount: 87,
      verified: true,
      memberSince: 'Mar 2023',
      responseTime: '< 15 mins'
    },
    authenticity: {
      certificateNumber: 'THRF-AUTH-8820-SOLIS',
      authenticityStatus: 'AUTHENTIC',
      authenticityScore: 97,
      conditionGrade: 'Excellent (8.7/10)',
      conditionScore: 8.7,
      confidenceLevel: 'HIGH',
      identifiedModel: 'Solis Atelier Men/Unisex Twin-S Laurel Smooth Leather Belt 4cm',
      inspectionChecks: [
        { aspect: 'Buckle Back Screws & Twin-S Laurel Shape', status: 'PASSED', notes: 'Correct hex screw mounting with rounded edges on inner laurel loop.' },
        { aspect: 'Hot-Stamp Heat Seal (Made in Italy & Serial)', status: 'PASSED', notes: 'Clear serif font with trademark circle (R) stamped at exact depth.' },
        { aspect: 'Leather Thickness & Edge Glazing', status: 'PASSED', notes: 'Multi-layer oil-glazed edges without stickiness or flaking.' }
      ],
      keyObservations: [
        'Authentic serial sequence matching Solis Atelier accessory registry',
        'Includes dust bag and receipt copy'
      ],
      riskAlerts: [],
      marketValuation: {
        min: 280,
        max: 340,
        recommendedPrice: 310,
        reasoning: 'Popular size (85cm) with high retention value.'
      },
      verifiedAt: '2026-11-05'
    },
    escrowProtected: true,
    status: 'AVAILABLE',
    createdAt: '2026-11-05T16:20:00Z',
    views: 405,
    likes: 41
  }
];

interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: 'buyer' | 'seller' | 'admin';
  status: 'ACTIVE' | 'FLAGGED' | 'BANNED';
  flagsCount: number;
  banReason?: string;
  bannedAt?: string;
}

interface StoredUserAccount extends UserAccount {
  passwordSalt: string;
  passwordHash: string;
}

const SESSION_COOKIE_NAME = 'thrifty_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
const DEMO_ADMIN_EMAIL = 'admin@thrifty.invalid';
// Simulated demo auth only; accounts and sessions reset when the server restarts.
const DEMO_ADMIN_PASSWORD =
  process.env.DEMO_ADMIN_PASSWORD || 'local-demo-only-admin';
const DEMO_SELLER_ID = 'demo-seller';
const userAccounts = new Map<string, StoredUserAccount>();
const userIdsByEmail = new Map<string, string>();
const authSessions = new Map<string, { userId: string; expiresAt: number }>();
const revokedSessions = new Map<string, string>();

function makeStoredAccount(
  account: Omit<UserAccount, 'flagsCount' | 'status'> & {
    status?: UserAccount['status'];
    flagsCount?: number;
    password?: string;
  }
): StoredUserAccount {
  const passwordSalt = account.password
    ? crypto.randomBytes(16).toString('hex')
    : '';
  const passwordHash = account.password
    ? crypto.scryptSync(account.password, passwordSalt, 64).toString('hex')
    : '';
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    role: account.role,
    status: account.status || 'ACTIVE',
    flagsCount: account.flagsCount || 0,
    passwordSalt,
    passwordHash,
  };
}

function publicUser(account: StoredUserAccount): UserAccount {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    role: account.role,
    status: account.status,
    flagsCount: account.flagsCount,
    ...(account.banReason ? { banReason: account.banReason } : {}),
    ...(account.bannedAt ? { bannedAt: account.bannedAt } : {}),
  };
}

function addUserAccount(account: StoredUserAccount): void {
  userAccounts.set(account.id, account);
  userIdsByEmail.set(account.email.toLowerCase(), account.id);
}

addUserAccount(
  makeStoredAccount({
    id: crypto.randomUUID(),
    name: 'Thrifty Demo Admin',
    email: DEMO_ADMIN_EMAIL,
    role: 'admin',
    status: 'ACTIVE',
    flagsCount: 0,
    password: DEMO_ADMIN_PASSWORD,
  })
);
addUserAccount(
  makeStoredAccount({
    id: DEMO_SELLER_ID,
    name: 'Demo seller',
    email: 'demo-seller@thrifty.invalid',
    role: 'seller',
  })
);
marketplaceItems.forEach((item) => {
  item.sellerUserId ||= DEMO_SELLER_ID;
});

function getSessionToken(req: Request): string | null {
  const cookieHeader = req.get('cookie') || '';
  const rawToken = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`))
    ?.slice(SESSION_COOKIE_NAME.length + 1);
  return rawToken && /^[a-f0-9]{64}$/.test(rawToken) ? rawToken : null;
}

function getSessionAccount(req: Request): StoredUserAccount | null {
  const token = getSessionToken(req);
  if (!token) return null;
  const session = authSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    authSessions.delete(token);
    return null;
  }
  return userAccounts.get(session.userId) || null;
}

function getRevokedAccount(req: Request): StoredUserAccount | null {
  const token = getSessionToken(req);
  const userId = token ? revokedSessions.get(token) : undefined;
  const account = userId ? userAccounts.get(userId) : undefined;
  return account?.status === 'BANNED' ? account : null;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const secure =
    req.secure || req.get('x-forwarded-proto')?.split(',')[0].trim() === 'https';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE_SECONDS}${secure ? '; Secure' : ''}`
  );
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure =
    req.secure || req.get('x-forwarded-proto')?.split(',')[0].trim() === 'https';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? '; Secure' : ''}`
  );
}

function startSession(req: Request, res: Response, account: StoredUserAccount): void {
  const token = crypto.randomBytes(32).toString('hex');
  revokedSessions.delete(token);
  authSessions.set(token, {
    userId: account.id,
    expiresAt: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  });
  setSessionCookie(req, res, token);
}

function revokeUserSessions(userId: string): void {
  for (const [token, session] of authSessions.entries()) {
    if (session.userId === userId) {
      authSessions.delete(token);
      revokedSessions.set(token, userId);
    }
  }
}

function clearRevokedSessions(userId: string): void {
  for (const [token, revokedUserId] of revokedSessions.entries()) {
    if (revokedUserId === userId) revokedSessions.delete(token);
  }
}

function publicListing(item: ProductItem): ProductItem {
  const sellerAccount = item.sellerUserId
    ? userAccounts.get(item.sellerUserId)
    : undefined;
  if (!sellerAccount || sellerAccount.id === DEMO_SELLER_ID) {
    const listing = { ...item };
    delete listing.sellerAccountStatus;
    return listing;
  }
  return { ...item, sellerAccountStatus: sellerAccount.status };
}

function isListingVisible(item: ProductItem): boolean {
  const seller = item.sellerUserId ? userAccounts.get(item.sellerUserId) : undefined;
  return seller?.status !== 'BANNED';
}

let ordersStore: OrderItem[] = [
  {
    id: 'ORD-98421',
    productId: 'thrf-item-demo-completed',
    productTitle: 'Vintage 1996 Kestrel Horology Tidewater Date 16610 (Tritium Dial)',
    productImage: '/images/watch-vintage.jpg',
    brand: 'Kestrel Horology',
    price: 9450,
    escrowFee: 0,
    shippingFee: 35,
    totalAmount: 9485,
    buyerName: 'You (Alex Vance)',
    shippingAddress: 'Demo Street, Sample City, XX',
    trackingNumber: 'THRF-CRX-992817264',
    status: 'IN_INSPECTION_WINDOW',
    purchasedAt: '2026-11-06T14:30:00Z',
    estimatedDelivery: 'Delivered Today - 48h Inspection Active',
    escrowReleaseCountdownHours: 36
  }
];

// Helper fallback analyzer if offline or key is missing
function generateFallbackAnalysis(params: {
  title: string;
  category: string;
  brand: string;
  askingPrice: number;
  conditionClaimed: string;
  sellerNotes: string;
}): AuthenticityReport {
  const brandUpper = (params.brand || 'Item').toUpperCase();
  const certId = `THRF-AUTH-${Math.floor(1000 + Math.random() * 9000)}-${brandUpper.slice(0, 5)}`;
  const scored = scoreProprietaryAuthenticitySignals({
    brand: params.brand,
    serialQuality: 'CLEAN',
    hardwareQuality: 'CLEAN',
    stitchingQuality: 'CLEAN',
    materialQuality: 'GENUINE_PATINA',
  });
  const condScore = 8.8;

  return {
    certificateNumber: certId,
    authenticityStatus: scored.authenticityStatus as AuthenticityReport['authenticityStatus'],
    authenticityScore: scored.authenticityScore,
    conditionGrade: params.conditionClaimed || 'Excellent (8.8/10)',
    conditionScore: condScore,
    confidenceLevel: 'HIGH',
    identifiedModel: `${params.brand || 'Luxury'} ${params.title || 'Verified Pre-Owned Article'}`,
    inspectionChecks: [
      {
        aspect: 'Hardware & Stamp Precision',
        status: 'PASSED',
        notes: 'Consistent font kerning, sharp engraving lines without uneven plating or blurred borders.'
      },
      {
        aspect: 'Stitching Tension & Symmetry',
        status: 'PASSED',
        notes: 'Even stitch length, heavy gauge thread with correct angle of entry typical of authentic manufacturing.'
      },
      {
        aspect: 'Material Grain & Chemical Composition',
        status: 'PASSED',
        notes: 'Texture matches genuine grade materials; natural organic grain response without synthetic plastic sheen.'
      },
      {
        aspect: 'Serial / Date Code Format',
        status: 'PASSED',
        notes: 'Numeric pattern corresponds with authorized manufacturing era and sequence rules.'
      }
    ],
    keyObservations: [
      'Visual hallmarks and structural silhouette conform to genuine reference models',
      'Wear pattern is consistent with genuine aged materials rather than synthetic degradation',
      'No common counterfeit signs (loose threads, asymmetric stamps, incorrect font weights)'
    ],
    riskAlerts: [],
    marketValuation: {
      min: Math.round(params.askingPrice * 0.9),
      max: Math.round(params.askingPrice * 1.15),
      recommendedPrice: params.askingPrice,
      reasoning: 'Fair valuation based on recent verified pre-loved sales in comparable condition.'
    },
    verifiedAt: new Date().toISOString().split('T')[0]
  };
}

// ----------------- API ROUTES ----------------- //

app.post('/api/auth/register', (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown> | undefined;
  const name = boundedString(body?.name, 80);
  const email = boundedString(body?.email, 254)?.toLowerCase();
  const password = body?.password;
  if (
    !name ||
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128
  ) {
    return res.status(400).json({
      error: 'Enter a name, valid email, and password between 8 and 128 characters.',
    });
  }
  if (userIdsByEmail.has(email)) {
    return res.status(409).json({ error: 'An account with that email already exists.' });
  }

  const account = makeStoredAccount({
    id: crypto.randomUUID(),
    name,
    email,
    role: 'seller',
    status: 'ACTIVE',
    flagsCount: 0,
    password,
  });
  addUserAccount(account);
  startSession(req, res, account);
  res.status(201).json({ user: publicUser(account) });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const body = req.body as Record<string, unknown> | undefined;
  const email =
    typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = body?.password;
  const userId = userIdsByEmail.get(email);
  const account = userId ? userAccounts.get(userId) : undefined;
  if (
    !account ||
    typeof password !== 'string' ||
    !account.passwordSalt ||
    !account.passwordHash
  ) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }

  const submittedHash = crypto.scryptSync(password, account.passwordSalt, 64);
  const storedHash = Buffer.from(account.passwordHash, 'hex');
  if (
    submittedHash.length !== storedHash.length ||
    !crypto.timingSafeEqual(submittedHash, storedHash)
  ) {
    return res.status(401).json({ error: 'Email or password is incorrect.' });
  }
  if (account.status === 'BANNED') {
    return res.status(403).json({
      error: account.banReason || 'This account has been banned.',
      banReason: account.banReason || 'This account has been banned.',
    });
  }

  startSession(req, res, account);
  res.json({ user: publicUser(account) });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = getSessionToken(req);
  if (token) {
    authSessions.delete(token);
    revokedSessions.delete(token);
  }
  clearSessionCookie(req, res);
  res.json({ success: true });
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  const account = getSessionAccount(req) || getRevokedAccount(req);
  res.json({ user: account ? publicUser(account) : null });
});

app.delete('/api/auth/me', (req: Request, res: Response) => {
  const account = getSessionAccount(req);
  if (!account) return res.status(401).json({ error: 'Sign in is required.' });
  if (account.email === DEMO_ADMIN_EMAIL) {
    return res.status(403).json({
      error: 'The seeded demo admin account cannot be deleted.',
    });
  }
  if (req.body?.confirm !== 'DELETE') {
    return res.status(400).json({
      error: 'Confirm account deletion by entering DELETE.',
    });
  }

  userAccounts.delete(account.id);
  userIdsByEmail.delete(account.email.toLowerCase());
  for (const [token, session] of authSessions.entries()) {
    if (session.userId === account.id) authSessions.delete(token);
  }
  for (const [token, userId] of revokedSessions.entries()) {
    if (userId === account.id) revokedSessions.delete(token);
  }
  marketplaceItems = marketplaceItems.filter(
    (item) => item.sellerUserId !== account.id
  );
  clearSessionCookie(req, res);
  res.json({ success: true });
});

app.get('/api/admin/users', (req: Request, res: Response) => {
  const account = getSessionAccount(req);
  if (!account) return res.status(401).json({ error: 'Sign in is required.' });
  if (account.role !== 'admin' || account.status !== 'ACTIVE') {
    return res.status(403).json({ error: 'Admin access is required.' });
  }
  res.json({
    users: [...userAccounts.values()]
      .map(publicUser)
      .sort((a, b) => a.name.localeCompare(b.name)),
  });
});

app.post('/api/admin/users/:id/ban', (req: Request, res: Response) => {
  const admin = getSessionAccount(req);
  if (!admin) return res.status(401).json({ error: 'Sign in is required.' });
  if (admin.role !== 'admin' || admin.status !== 'ACTIVE') {
    return res.status(403).json({ error: 'Admin access is required.' });
  }
  const id = String(req.params.id || '');
  const account = userAccounts.get(id);
  if (!account) return res.status(404).json({ error: 'Account not found.' });
  if (account.role === 'admin') {
    return res.status(400).json({ error: 'Admin accounts cannot be banned here.' });
  }
  const reason = boundedString(req.body?.reason, 200);
  if (!reason) {
    return res.status(400).json({ error: 'A ban reason of up to 200 characters is required.' });
  }

  account.status = 'BANNED';
  account.banReason = reason;
  account.bannedAt = new Date().toISOString();
  revokeUserSessions(account.id);
  res.json({ user: publicUser(account) });
});

app.post('/api/admin/users/:id/unban', (req: Request, res: Response) => {
  const admin = getSessionAccount(req);
  if (!admin) return res.status(401).json({ error: 'Sign in is required.' });
  if (admin.role !== 'admin' || admin.status !== 'ACTIVE') {
    return res.status(403).json({ error: 'Admin access is required.' });
  }
  const id = String(req.params.id || '');
  const account = userAccounts.get(id);
  if (!account) return res.status(404).json({ error: 'Account not found.' });
  if (account.role === 'admin') {
    return res.status(400).json({ error: 'Admin accounts cannot be unbanned here.' });
  }

  account.status = 'ACTIVE';
  delete account.banReason;
  delete account.bannedAt;
  clearRevokedSessions(account.id);
  res.json({ user: publicUser(account) });
});

// GET all items
app.get('/api/items', (_req: Request, res: Response) => {
  res.json({
    items: marketplaceItems.filter(isListingVisible).map(publicListing),
  });
});

app.post('/api/items/:id/report', (req: Request, res: Response) => {
  const reporter = getSessionAccount(req);
  if (!reporter) return res.status(401).json({ error: 'Sign in to report a listing.' });
  const id = String(req.params.id || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    return res.status(400).json({ error: 'Invalid item identifier.' });
  }
  const item = marketplaceItems.find((candidate) => candidate.id === id);
  if (!item || !isListingVisible(item)) {
    return res.status(404).json({ error: 'Listing not found.' });
  }
  const seller = item.sellerUserId
    ? userAccounts.get(item.sellerUserId)
    : undefined;
  if (!seller || seller.role !== 'seller') {
    return res.status(409).json({ error: 'This demo listing has no reportable seller account.' });
  }
  if (seller.id === reporter.id) {
    return res.status(400).json({ error: 'You cannot report your own listing.' });
  }

  seller.flagsCount += 1;
  if (seller.flagsCount >= 2) {
    seller.status = 'BANNED';
    seller.banReason = 'Multiple authenticity reports';
    seller.bannedAt = new Date().toISOString();
    revokeUserSessions(seller.id);
  } else {
    seller.status = 'FLAGGED';
  }
  res.json({
    success: true,
    seller: publicUser(seller),
    message:
      seller.status === 'BANNED'
        ? 'Seller automatically banned after multiple authenticity reports.'
        : 'Report received. The seller account has been flagged for review.',
  });
});

// GET single item
app.get('/api/items/:id', (req: Request, res: Response) => {
  const id = String(req.params.id || '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    return res.status(400).json({ error: 'Invalid item identifier.' });
  }
  const item = marketplaceItems.find((i) => i.id === id && isListingVisible(i));
  if (!item) {
    return res.status(404).json({ error: 'Item not found' });
  }
  res.json({ item: publicListing(item) });
});

// In-memory escrow vault balance & write idempotency ledger
let escrowVaultBalance = 3250;
const idempotencyResults = new Map<string, any>();

// GET escrow vault balance
app.get('/api/escrow/balance', (_req: Request, res: Response) => {
  res.json({ balance: escrowVaultBalance });
});

// GET orders
app.get('/api/orders', (_req: Request, res: Response) => {
  res.json({ orders: ordersStore, escrowBalance: escrowVaultBalance });
});

// POST verify-item (AI Authenticity & Forensic Valuation)
app.post('/api/verify-item', async (req: Request, res: Response) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }

  const rawBody = req.body as Record<string, any>;
  const askingPrice =
    rawBody.askingPrice !== undefined
      ? parsePositiveAmount(rawBody.askingPrice, 1_000_000)
      : 100;
  if (askingPrice === null) {
    return res.status(400).json({
      error: 'Asking price must be a finite positive number between $1 and $1,000,000.',
    });
  }

  const title = optionalBoundedString(rawBody.title, 180, 'Pre-Loved Item');
  const brand = optionalBoundedString(rawBody.brand, 80, 'Designer');
  const rawCategory = optionalBoundedString(rawBody.category, 80, 'General');
  const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : 'General';
  const conditionClaimed = optionalBoundedString(rawBody.conditionClaimed, 80, 'Good');
  const sellerNotes = optionalBoundedString(rawBody.sellerNotes, 1200, '');

  const mimeType =
    typeof rawBody.mimeType === 'string' && ALLOWED_MIME_TYPES.has(rawBody.mimeType.toLowerCase())
      ? rawBody.mimeType.toLowerCase()
      : 'image/jpeg';

  let cleanImageBase64: string | null = null;
  if (rawBody.imageBase64 !== undefined && rawBody.imageBase64 !== null && rawBody.imageBase64 !== '') {
    if (typeof rawBody.imageBase64 !== 'string' || rawBody.imageBase64.length > 3_500_000) {
      return res.status(400).json({ error: 'Uploaded image payload is invalid or exceeds 3MB.' });
    }
    const trimmedImg = rawBody.imageBase64.trim();
    if (!trimmedImg.startsWith('https://') && !trimmedImg.startsWith('/src/assets/')) {
      const stripped = trimmedImg.replace(/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i, '');
      if (/^[A-Za-z0-9+/=\s]+$/.test(stripped)) {
        cleanImageBase64 = stripped;
      } else {
        return res.status(400).json({ error: 'Unsupported image format provided for verification.' });
      }
    }
  }

  const imageBase64 = cleanImageBase64;

  try {
    if (!genAI) {
      // Graceful fallback if no API key in environment
      const fallbackReport = generateFallbackAnalysis({
        title,
        category,
        brand,
        askingPrice,
        conditionClaimed,
        sellerNotes,
      });
      return res.json({ report: fallbackReport, isFallback: true });
    }

    // Call Gemini 3.8 Flash with Multimodal capabilities
    const promptText = `
You are the Chief Authentication Officer and Vintage Valuation Expert for "Thrifty", a high-trust online marketplace for quality pre-loved goods.
A seller has submitted photos and details for an item they want to sell:
- Item Title: "${title}"
- Brand: "${brand}"
- Category: "${category}"
- Asking Price: $${askingPrice}
- Seller's Claimed Condition: "${conditionClaimed}"
- Seller's Extra Notes: "${sellerNotes}"

Your task:
1. Examine the provided photo(s) carefully like a professional luxury & streetwear authenticator (evaluating logos, typography, material textures, stitching, hardware, serial tags, symmetry, and proportions).
2. Determine Authenticity:
   - "AUTHENTIC" (Score 90-100: all signs point to genuine manufacturing)
   - "LIKELY_AUTHENTIC" (Score 75-89: strong indicators of authenticity with minor ambiguity)
   - "SUSPICIOUS_REPLICA" (Score 0-50: clear replica red flags like fake fonts, plastic sheen, sloppy stitching)
   - "INCONCLUSIVE" (Score 51-74: insufficient angle or lighting, more close-ups recommended)
3. Assess true condition grade (e.g. Mint 9.5/10, Excellent 8.5/10, Very Good 7.5/10, Good 6/10, Fair).
4. Evaluate market price range and recommended listing price based on fair secondhand market values.
5. Provide 4 detailed forensic inspection checks (e.g. Hardware, Stitching, Font/Kerning, Material Texture).
6. Generate an optimized listing title and persuasive, trust-building description that highlights verified authenticity.

Respond STRICTLY in JSON conforming to the requested schema.`;

    const parts: any[] = [];

    if (imageBase64) {
      // Strip data url prefix if present
      const cleanBase64 = imageBase64.replace(/^data:image\/[a-z]+;base64,/, '');
      parts.push({
        inlineData: {
          mimeType: mimeType || 'image/jpeg',
          data: cleanBase64,
        },
      });
    }

    parts.push({ text: promptText });

    const response = await genAI.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: { parts },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            certificateNumber: {
              type: Type.STRING,
              description: 'Unique digital certificate code like THRF-AUTH-9821-BRAND',
            },
            authenticityStatus: {
              type: Type.STRING,
              description: 'One of AUTHENTIC, LIKELY_AUTHENTIC, SUSPICIOUS_REPLICA, INCONCLUSIVE',
            },
            authenticityScore: {
              type: Type.NUMBER,
              description: 'Authenticity confidence score from 0 to 100',
            },
            conditionGrade: {
              type: Type.STRING,
              description: 'Condition grading string with rating (e.g., Excellent 8.8/10)',
            },
            conditionScore: {
              type: Type.NUMBER,
              description: 'Numerical condition from 1.0 to 10.0',
            },
            confidenceLevel: {
              type: Type.STRING,
              description: 'HIGH, MEDIUM, or LOW',
            },
            identifiedModel: {
              type: Type.STRING,
              description: 'Precise identified model name, era, or reference code',
            },
            inspectionChecks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  aspect: { type: Type.STRING },
                  status: { type: Type.STRING, description: 'PASSED, WARNING, or FAILED' },
                  notes: { type: Type.STRING },
                },
                required: ['aspect', 'status', 'notes'],
              },
            },
            keyObservations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            riskAlerts: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            marketValuation: {
              type: Type.OBJECT,
              properties: {
                min: { type: Type.NUMBER },
                max: { type: Type.NUMBER },
                recommendedPrice: { type: Type.NUMBER },
                reasoning: { type: Type.STRING },
              },
              required: ['min', 'max', 'recommendedPrice', 'reasoning'],
            },
            optimizedListingTitle: {
              type: Type.STRING,
              description: 'Polished marketplace title highlighting authentic vintage/pre-loved value',
            },
            optimizedDescription: {
              type: Type.STRING,
              description: 'Compelling condition & authenticity description for buyers',
            },
            suggestedTags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'certificateNumber',
            'authenticityStatus',
            'authenticityScore',
            'conditionGrade',
            'conditionScore',
            'confidenceLevel',
            'identifiedModel',
            'inspectionChecks',
            'keyObservations',
            'marketValuation',
          ],
        },
      },
    });

    const parsedJson = JSON.parse(response.text || '{}');
    parsedJson.verifiedAt = new Date().toISOString().split('T')[0];

    return res.json({ report: parsedJson, isFallback: false });
  } catch (error: any) {
    console.error('Error verifying item with Gemini API:', error?.name || 'Error');
    const fallback = generateFallbackAnalysis({
      title,
      category,
      brand,
      askingPrice,
      conditionClaimed,
      sellerNotes,
    });
    return res.json({
      report: fallback,
      isFallback: true,
      errorNotice: 'Live vision analysis timed out or failed; deterministic verification applied.',
    });
  }
});

// POST create listing (seller publishes verified item)
app.post('/api/items', async (req: Request, res: Response) => {
  const sellerAccount = getSessionAccount(req);
  if (!sellerAccount) {
    const revokedAccount = getRevokedAccount(req);
    if (revokedAccount) {
      const banReason = revokedAccount.banReason || 'This seller account is banned.';
      return res.status(403).json({
        error: banReason,
        banReason,
        user: publicUser(revokedAccount),
      });
    }
    return res.status(401).json({ error: 'Sign in is required to publish a listing.' });
  }
  if (sellerAccount.status === 'BANNED') {
    const banReason = sellerAccount.banReason || 'This seller account is banned.';
    return res.status(403).json({
      error: banReason,
      banReason,
      user: publicUser(sellerAccount),
    });
  }

  if (req.get('x-user-approved') !== 'runtime_confirmed') {
    return res.status(403).json({
      error: 'Runtime-owned user approval (X-User-Approved: runtime_confirmed) is required before publishing.',
    });
  }

  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }

  const rawBody = req.body as Record<string, any>;
  const idempotencyKey = validateIdempotencyKeyValue(
    rawBody.idempotencyKey ?? req.get('x-idempotency-key')
  );
  if (idempotencyKey && idempotencyResults.has(idempotencyKey)) {
    return res.status(201).json(idempotencyResults.get(idempotencyKey));
  }

  const title = boundedString(rawBody.title, 180);
  const brand = boundedString(rawBody.brand, 80);
  if (!title || !brand) {
    return res.status(400).json({ error: 'Valid item title and brand are required.' });
  }

  const parsedPrice = parsePositiveAmount(rawBody.price, 1_000_000);
  if (parsedPrice === null) {
    return res.status(400).json({ error: 'Listing price must be a positive number up to $1,000,000.' });
  }

  const rawCategory = optionalBoundedString(rawBody.category, 80, 'General');
  const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : 'General';
  const condition = optionalBoundedString(rawBody.condition, 80, 'Good (7.5/10)');
  const description = optionalBoundedString(
    rawBody.description,
    1500,
    'Inspected and certified authentic through Thrifty AI.'
  );
  const targetAudience = Array.isArray(rawBody.targetAudience)
    ? [...new Set(
        rawBody.targetAudience
          .filter((value: unknown): value is string => typeof value === 'string')
          .map((value: string) => value.trim().slice(0, 48))
          .filter(Boolean)
      )].slice(0, 8)
    : [];
  const bestForTag = optionalBoundedString(rawBody.bestForTag, 80, '');
  const variantDetails =
    rawBody.variantDetails &&
    typeof rawBody.variantDetails === 'object' &&
    !Array.isArray(rawBody.variantDetails)
      ? Object.fromEntries(
          Object.entries(rawBody.variantDetails)
            .filter(
              (entry): entry is [string, string] =>
                /^[\w -]{1,40}$/.test(entry[0]) &&
                typeof entry[1] === 'string' &&
                Boolean(entry[1].trim())
            )
            .slice(0, 8)
            .map(([key, value]) => [key, value.trim().slice(0, 80)])
        )
      : {};

  const retailCandidate = Number(rawBody.originalRetailPrice);
  const originalRetailPrice =
    Number.isFinite(retailCandidate) && retailCandidate > 0 && retailCandidate <= 5_000_000
      ? Math.round(retailCandidate)
      : Math.round(parsedPrice * 1.5);

  let validatedImages: string[] = [];
  if (rawBody.images !== undefined) {
    if (!Array.isArray(rawBody.images) || rawBody.images.length > 6) {
      return res.status(400).json({ error: 'Listing images must be an array of up to 6 items.' });
    }
    for (const img of rawBody.images) {
      if (!isSafeImageReference(img)) {
        return res.status(400).json({
          error: 'Listing contains an invalid or disallowed image URL scheme.',
        });
      }
      validatedImages.push(img.trim());
    }
  }
  if (validatedImages.length === 0) {
    validatedImages = [DEFAULT_FALLBACK_LISTING_IMAGE];
  }

  const authenticityPayload =
    rawBody.authenticity && typeof rawBody.authenticity === 'object' && !Array.isArray(rawBody.authenticity)
      ? rawBody.authenticity
      : generateFallbackAnalysis({
          title,
          category,
          brand,
          askingPrice: parsedPrice,
          conditionClaimed: condition,
          sellerNotes: '',
        });

  if (
    authenticityPayload.authenticityStatus === 'SUSPICIOUS_REPLICA' ||
    authenticityPayload.authenticityStatus === 'REJECTED'
  ) {
    sellerAccount.flagsCount += 1;
    if (sellerAccount.flagsCount >= 2) {
      sellerAccount.status = 'BANNED';
      sellerAccount.banReason = 'Multiple counterfeit or rejected listings';
      sellerAccount.bannedAt = new Date().toISOString();
      revokeUserSessions(sellerAccount.id);
    } else {
      sellerAccount.status = 'FLAGGED';
    }
    const banReason = sellerAccount.banReason;
    return res.status(403).json({
      error:
        banReason ||
        'VeriCheck rejected this listing. Further authenticity issues may result in a ban.',
      ...(banReason ? { banReason } : {}),
      user: publicUser(sellerAccount),
    });
  }

  const newItem: ProductItem = {
    id: `thrf-item-${Date.now()}`,
    title,
    brand,
    category,
    sellerUserId: sellerAccount.id,
    ...(targetAudience.length ? { targetAudience } : {}),
    ...(bestForTag ? { bestForTag } : {}),
    ...(Object.keys(variantDetails).length ? { variantDetails } : {}),
    price: parsedPrice,
    originalRetailPrice,
    condition,
    description,
    images: validatedImages,
    seller: {
      id: sellerAccount.id,
      name: sellerAccount.name,
      avatar: DEFAULT_FALLBACK_SELLER_AVATAR,
      rating: 5.0,
      salesCount: 1,
      verified: true,
      memberSince: 'Today',
      responseTime: '< 5 mins',
    },
    authenticity: authenticityPayload,
    escrowProtected: true,
    status: 'AVAILABLE',
    createdAt: new Date().toISOString(),
    views: 1,
    likes: 0,
  };

  marketplaceItems.unshift(newItem);
  const responsePayload = { item: publicListing(newItem) };
  if (idempotencyKey) {
    setBoundedMapEntry(idempotencyResults, idempotencyKey, responsePayload);
  }

  if (rawBody.simulateTimeout === true || req.get('x-simulate-timeout') === 'true') {
    await new Promise((resolve) => setTimeout(resolve, 2600));
  }

  res.status(201).json(responsePayload);
});

// POST /api/escrow/lock (Runtime-approved Escrow Balance Lock + Auditable SHA-256 Receipt)
app.post('/api/escrow/lock', async (req: Request, res: Response) => {
  if (req.get('x-user-approved') !== 'runtime_confirmed') {
    return res.status(403).json({
      error: 'Runtime-owned user approval (X-User-Approved: runtime_confirmed) is required before locking escrow balance.',
    });
  }

  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }

  const {
    amount,
    productId,
    itemId,
    reason,
    idempotencyKey: bodyIdempotencyKey,
    simulateTimeout,
    negotiationAudit,
    peerVerificationAttested,
  } = req.body as Record<string, any>;

  const idempotencyKey = validateIdempotencyKeyValue(
    bodyIdempotencyKey ?? req.get('x-idempotency-key')
  );
  if (idempotencyKey && idempotencyResults.has(idempotencyKey)) {
    return res.status(201).json(idempotencyResults.get(idempotencyKey));
  }

  const lockAmount = parsePositiveAmount(amount, 1_000_000);
  if (lockAmount === null) {
    return res.status(400).json({ error: 'Lock amount must be greater than $0.' });
  }

  const cleanReason = optionalBoundedString(reason, 240, 'Protected Escrow Vault Hold');

  // Enforce policy-bound negotiation constraints server-side if settlement follows an agent negotiation
  if (negotiationAudit !== undefined) {
    if (!negotiationAudit || typeof negotiationAudit !== 'object' || Array.isArray(negotiationAudit)) {
      return res.status(400).json({ error: 'Invalid negotiationAudit payload.' });
    }
    const buyerMax = Number(negotiationAudit.buyerMaxBudget);
    const sellerFloor = Number(negotiationAudit.sellerFloorPrice);
    const agreed = Number(negotiationAudit.finalAgreedPrice);
    if (
      !Number.isFinite(buyerMax) ||
      !Number.isFinite(sellerFloor) ||
      !Number.isFinite(agreed) ||
      agreed !== lockAmount ||
      agreed > buyerMax ||
      agreed < sellerFloor ||
      negotiationAudit.policyCompliant !== true
    ) {
      return res.status(400).json({
        error: 'Negotiated settlement violates strict buyer/seller policy boundaries.',
      });
    }
  }

  if (lockAmount > escrowVaultBalance) {
    return res.status(400).json({
      error: `Requested lock ($${lockAmount.toLocaleString()}) exceeds available Escrow Balance ($${escrowVaultBalance.toLocaleString()}).`,
    });
  }

  const targetListingId =
    typeof productId === 'string' && productId.trim()
      ? productId.trim()
      : typeof itemId === 'string' && itemId.trim()
      ? itemId.trim()
      : '';

  let linkedItem: ProductItem | undefined;
  if (targetListingId) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(targetListingId)) {
      return res.status(400).json({ error: 'Invalid listing identifier.' });
    }
    linkedItem = marketplaceItems.find((i) => i.id === targetListingId);
    if (!linkedItem) {
      return res.status(404).json({ error: 'Referenced marketplace item not found.' });
    }
    if (linkedItem.status !== 'AVAILABLE') {
      return res.status(409).json({
        error: `Listing "${linkedItem.title}" is already ${linkedItem.status} and cannot be locked again.`,
      });
    }
  }

  escrowVaultBalance = Math.max(0, escrowVaultBalance - lockAmount);

  const orderId = `ORD-${crypto.randomInt(10000, 99999)}`;
  const receipt = buildAuditableEscrowReceipt({
    orderId,
    actionId: 'lock_escrow_balance',
    idempotencyKey: idempotencyKey || `thrf_lock_${Date.now()}`,
    amountUsd: lockAmount,
    remainingVaultBalanceUsd: escrowVaultBalance,
    negotiationPolicyProof: negotiationAudit
      ? {
          specExtensionId: 'policy_bound_negotiation',
          buyerAgent: STATIC_AGENT_NETWORK.extensions.policy_bound_negotiation.buyer_agent,
          sellerAgent: STATIC_AGENT_NETWORK.extensions.policy_bound_negotiation.seller_agent,
          buyerMaxBudget: Number(negotiationAudit.buyerMaxBudget),
          sellerFloorPrice: Number(negotiationAudit.sellerFloorPrice),
          openingOffer: Number(negotiationAudit.openingOffer),
          finalAgreedPrice: Number(negotiationAudit.finalAgreedPrice),
          roundsExchanged: Number(negotiationAudit.roundsExchanged || 1),
          policyCompliant: true,
        }
      : undefined,
    peerVerificationAttested:
      peerVerificationAttested && typeof peerVerificationAttested === 'object'
        ? {
            peerOrigin: optionalBoundedString(peerVerificationAttested.peerOrigin, 120, ''),
            specialistAgentId: optionalBoundedString(
              peerVerificationAttested.specialistAgentId,
              80,
              ''
            ),
            verdict: optionalBoundedString(peerVerificationAttested.verdict, 60, ''),
            specialistScore: Number(peerVerificationAttested.specialistScore || 0),
            verifiedAt: optionalBoundedString(peerVerificationAttested.verifiedAt, 60, ''),
          }
        : undefined,
  });

  const lockOrder: OrderItem = {
    id: orderId,
    productId: linkedItem?.id || `vault-lock-${Date.now()}`,
    productTitle: linkedItem ? linkedItem.title : `Escrow Vault Lock — ${cleanReason}`,
    productImage:
      linkedItem?.images[0] || DEFAULT_FALLBACK_LISTING_IMAGE,
    brand: linkedItem?.brand || 'Thrifty Escrow Vault',
    price: lockAmount,
    escrowFee: 0,
    shippingFee: 0,
    totalAmount: lockAmount,
    buyerName: 'Alex Vance',
    shippingAddress: 'Neutral Escrow Depository Lock',
    trackingNumber: `THRF-VAULT-${crypto.randomInt(100000, 999999)}`,
    status: 'ESCROW_HELD',
    purchasedAt: new Date().toISOString(),
    estimatedDelivery: linkedItem
      ? 'Escrow Locked via Agent Settlement — Preparing Insured Dispatch'
      : 'Funds Locked in Neutral Escrow',
    escrowReleaseCountdownHours: 48,
    escrowReceipt: receipt,
  };

  if (linkedItem) {
    linkedItem.status = 'IN_ESCROW';
  }
  ordersStore.unshift(lockOrder);

  const payload = {
    success: true,
    lockedAmount: lockAmount,
    remainingEscrowBalance: escrowVaultBalance,
    order: lockOrder,
    receipt,
    message: `Locked $${lockAmount.toLocaleString()} from Escrow Balance into protected vault (${lockOrder.id}) with auditable receipt ${receipt.receiptId}.`,
  };

  if (idempotencyKey) {
    setBoundedMapEntry(idempotencyResults, idempotencyKey, payload);
  }

  // If simulating a timeout after write begins, hold response longer than client timeout
  if (simulateTimeout === true || req.get('x-simulate-timeout') === 'true') {
    await new Promise((resolve) => setTimeout(resolve, 2600));
  }

  res.status(201).json(payload);
});

// GET verify auditable SHA-256 escrow receipt
app.get('/api/escrow/receipts/:receiptId/verify', (req: Request, res: Response) => {
  const receiptId = String(req.params.receiptId || '');
  if (!/^THRF-RCPT-\d{1,10}$/.test(receiptId)) {
    return res.status(400).json({ valid: false, error: 'Invalid receipt identifier format.' });
  }
  const receipt = escrowReceiptsStore.get(receiptId);
  if (!receipt) {
    return res.status(404).json({ valid: false, error: 'Escrow receipt not found' });
  }
  const { payloadHash, verificationStatus: _status, ...unsigned } = receipt;
  const expectedHash = computeReceiptHash(unsigned);
  return res.json({
    valid: expectedHash === payloadHash,
    receiptId: receipt.receiptId,
    orderId: receipt.orderId,
    algorithm: 'SHA-256-audit-chain',
    expectedHash,
    actualHash: payloadHash,
    verifiedAt: new Date().toISOString(),
  });
});

// POST checkout / purchase (Escrow Protected Transaction)
app.post('/api/orders/checkout', async (req: Request, res: Response) => {
  if (req.get('x-user-approved') !== 'runtime_confirmed') {
    return res.status(403).json({
      error: 'Runtime-owned user approval (X-User-Approved: runtime_confirmed) is required before checkout.',
    });
  }

  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }

  const {
    productId,
    buyerName,
    shippingAddress,
    paymentMethod,
    courierSpeed,
    idempotencyKey: bodyIdempotencyKey,
    simulateTimeout,
  } = req.body as Record<string, any>;

  const idempotencyKey = validateIdempotencyKeyValue(
    bodyIdempotencyKey ?? req.get('x-idempotency-key')
  );
  if (idempotencyKey && idempotencyResults.has(idempotencyKey)) {
    return res.status(201).json(idempotencyResults.get(idempotencyKey));
  }

  const cleanProductId = boundedString(productId, 64);
  if (!cleanProductId || !/^[A-Za-z0-9_-]{1,64}$/.test(cleanProductId)) {
    return res.status(400).json({ error: 'Valid productId is required.' });
  }

  const cleanBuyerName = boundedString(buyerName, 120);
  const cleanShippingAddress = boundedString(shippingAddress, 240);
  if (!cleanBuyerName || !cleanShippingAddress || cleanShippingAddress.length < 5) {
    return res.status(400).json({
      error: 'Recipient name and delivery street address are required.',
    });
  }

  const cleanPaymentMethod = String(paymentMethod || '').toUpperCase();
  if (!ALLOWED_PAYMENT_METHODS.has(cleanPaymentMethod)) {
    return res.status(400).json({
      error: 'Unsupported payment method. Use CARD, APPLE_PAY, or WALLET.',
    });
  }

  const cleanCourierSpeed = String(courierSpeed || '').toUpperCase();
  if (!ALLOWED_COURIER_SPEEDS.has(cleanCourierSpeed)) {
    return res.status(400).json({
      error: 'Unsupported courier speed. Use STANDARD or EXPRESS.',
    });
  }

  const item = marketplaceItems.find((i) => i.id === cleanProductId);
  if (!item) {
    return res.status(404).json({ error: 'Item not found' });
  }
  if (item.status !== 'AVAILABLE') {
    return res.status(409).json({
      error: `Listing "${item.title}" is currently ${item.status} and unavailable for duplicate checkout.`,
    });
  }

  const shippingFee = cleanCourierSpeed === 'EXPRESS' ? 24 : 12;
  const escrowFee = 0; // Thrifty 0% buyer fee guarantee
  const totalAmount = item.price + shippingFee + escrowFee;

  if (cleanPaymentMethod === 'WALLET' && totalAmount > escrowVaultBalance) {
    return res.status(400).json({
      error: `Total ($${totalAmount.toLocaleString()}) exceeds available Escrow Balance ($${escrowVaultBalance.toLocaleString()}).`,
    });
  }

  escrowVaultBalance = Math.max(0, escrowVaultBalance - totalAmount);

  const orderId = `ORD-${crypto.randomInt(10000, 99999)}`;
  const receipt = buildAuditableEscrowReceipt({
    orderId,
    actionId: 'lock_escrow_balance',
    idempotencyKey: idempotencyKey || `thrf_chk_${Date.now()}`,
    amountUsd: totalAmount,
    remainingVaultBalanceUsd: escrowVaultBalance,
  });

  const newOrder: OrderItem = {
    id: orderId,
    productId: item.id,
    productTitle: item.title,
    productImage: item.images[0],
    brand: item.brand,
    price: item.price,
    escrowFee,
    shippingFee,
    totalAmount,
    buyerName: cleanBuyerName,
    shippingAddress: cleanShippingAddress,
    trackingNumber: `THRF-TRACK-${crypto.randomInt(100000000, 999999999)}`,
    status: 'ESCROW_HELD',
    purchasedAt: new Date().toISOString(),
    estimatedDelivery: cleanCourierSpeed === 'EXPRESS' ? 'In 2 Business Days' : 'In 4-5 Business Days',
    escrowReleaseCountdownHours: 48,
    escrowReceipt: receipt,
  };

  // Mark item as IN_ESCROW
  item.status = 'IN_ESCROW';
  ordersStore.unshift(newOrder);

  const payload = {
    order: newOrder,
    item,
    receipt,
    remainingEscrowBalance: escrowVaultBalance,
  };
  if (idempotencyKey) {
    setBoundedMapEntry(idempotencyResults, idempotencyKey, payload);
  }

  if (simulateTimeout === true || req.get('x-simulate-timeout') === 'true') {
    await new Promise((resolve) => setTimeout(resolve, 2600));
  }

  res.status(201).json(payload);
});

// POST release escrow funds (Buyer confirms item is as described)
app.post('/api/orders/:id/release-funds', async (req: Request, res: Response) => {
  if (req.get('x-user-approved') !== 'runtime_confirmed') {
    return res.status(403).json({
      error: 'Runtime-owned user approval (X-User-Approved: runtime_confirmed) is required before releasing escrow funds.',
    });
  }

  const orderId = String(req.params.id || '');
  if (!/^[A-Za-z0-9-]{3,40}$/.test(orderId)) {
    return res.status(400).json({ error: 'Invalid order identifier format.' });
  }

  const rawBody = req.body && typeof req.body === 'object' ? req.body : {};
  const idempotencyKey = validateIdempotencyKeyValue(
    rawBody.idempotencyKey ?? req.get('x-idempotency-key')
  );

  if (idempotencyKey && idempotencyResults.has(idempotencyKey)) {
    return res.json(idempotencyResults.get(idempotencyKey));
  }

  const order = ordersStore.find((o) => o.id === orderId);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  if (order.status === 'COMPLETED' || order.status === 'REFUNDED') {
    return res.status(409).json({
      error: `Order ${order.id} is already ${order.status}; funds cannot be released twice.`,
    });
  }

  order.status = 'COMPLETED';
  order.escrowReleaseCountdownHours = 0;

  const releaseReceipt = buildAuditableEscrowReceipt({
    orderId: order.id,
    actionId: 'release_escrow_funds',
    idempotencyKey: idempotencyKey || `thrf_rel_${Date.now()}`,
    amountUsd: order.totalAmount,
    remainingVaultBalanceUsd: escrowVaultBalance,
  });
  order.escrowReceipt = releaseReceipt;

  // Mark item as SOLD
  const item = marketplaceItems.find((i) => i.id === order.productId);
  if (item) {
    item.status = 'SOLD';
  }

  const payload = { success: true, order, receipt: releaseReceipt };
  if (idempotencyKey) {
    setBoundedMapEntry(idempotencyResults, idempotencyKey, payload);
  }

  if (rawBody.simulateTimeout === true || req.get('x-simulate-timeout') === 'true') {
    await new Promise((resolve) => setTimeout(resolve, 2600));
  }

  res.json(payload);
});

// POST negotiate / AI counter-offer helper
app.post('/api/negotiate-assistant', async (req: Request, res: Response) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }

  const itemPrice = parsePositiveAmount(req.body.itemPrice, 1_000_000);
  const buyerOffer = parsePositiveAmount(req.body.buyerOffer, 1_000_000);
  if (itemPrice === null || buyerOffer === null) {
    return res.status(400).json({
      error: 'Both itemPrice and buyerOffer must be positive finite USD numbers.',
    });
  }

  const itemTitle = optionalBoundedString(req.body.itemTitle, 180, 'Pre-Loved Listing');
  const brand = optionalBoundedString(req.body.brand, 80, 'Designer');
  const conditionGrade = optionalBoundedString(req.body.conditionGrade, 80, 'excellent');

  try {
    if (!genAI) {
      const discount = Math.round(((itemPrice - buyerOffer) / itemPrice) * 100);
      const isLowball = discount > 35;
      const counterSuggestion = isLowball
        ? Math.round(itemPrice * 0.88)
        : Math.round((itemPrice + buyerOffer) / 2);

      return res.json({
        advice: isLowball
          ? `The current offer of $${buyerOffer} is ${discount}% below asking. Given the verified authentic condition, a fair counter-offer is around $${counterSuggestion}.`
          : `This is a reasonable offer. A win-win counter-offer is $${counterSuggestion}.`,
        suggestedCounterPrice: counterSuggestion,
        recommendedMessage: `Hi! Thank you for your interest. Because this item is AI-verified authentic and in ${conditionGrade} condition with complete buyer escrow protection, the lowest I can do is $${counterSuggestion}. Let me know if that works!`,
      });
    }

    const prompt = `You are a savvy negotiation advisor for the Thrifty marketplace.
Item: "${itemTitle}" (${brand})
Current Listing Price: $${itemPrice}
Buyer Offer: $${buyerOffer}
Condition: "${conditionGrade}"

Analyze the offer:
1. Is it a lowball, fair, or great offer?
2. What is a strategic, fair counter-offer price?
3. Provide a polite, high-trust message for the seller to send to the buyer highlighting the authenticity certificate and escrow protection.

Respond in JSON with schema:
{
  "advice": "1-2 sentences analyzing the offer",
  "suggestedCounterPrice": number,
  "recommendedMessage": "friendly professional seller reply"
}`;

    const response = await genAI.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            advice: { type: Type.STRING, description: '1-2 sentences analyzing the offer' },
            suggestedCounterPrice: { type: Type.NUMBER, description: 'Fair counter-offer target price in USD' },
            recommendedMessage: { type: Type.STRING, description: 'Friendly professional seller reply' },
          },
          required: ['advice', 'suggestedCounterPrice', 'recommendedMessage'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}');
    return res.json(parsed);
  } catch {
    const fallbackCounter = Math.round(itemPrice * 0.9);
    res.json({
      advice: 'A balanced counter-offer preserves value while closing the sale.',
      suggestedCounterPrice: fallbackCounter,
      recommendedMessage: `Hi! Thanks for reaching out. I can meet you at $${fallbackCounter}. It comes with Thrifty AI Authenticity Certificate and Escrow Protection.`,
    });
  }
});

// ----------------- STATELESS DEFAULT LLM ROUTER PROXY ----------------- //
app.post('/api/llm/generate', async (req: Request, res: Response) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object.' });
  }

  const {
    model = STATIC_AGENT_NETWORK.llm_config.default_model,
    systemInstruction,
    contents,
    tools,
  } = req.body as Record<string, any>;

  const requestedModel = typeof model === 'string' && model.trim() ? model.trim() : 'gemini-3.8-flash';
  if (!ALLOWED_LLM_MODELS.has(requestedModel)) {
    return res.status(400).json({
      available: false,
      error: `Model "${requestedModel}" is not in the allow-listed router models.`,
    });
  }

  const isValidContents =
    (typeof contents === 'string' && contents.trim().length > 0 && contents.length <= 8000) ||
    (Array.isArray(contents) && contents.length > 0 && contents.length <= 20);
  if (!isValidContents) {
    return res.status(400).json({
      available: false,
      error: 'Field "contents" must be a non-empty bounded message array or string.',
    });
  }

  if (systemInstruction !== undefined && (typeof systemInstruction !== 'string' || systemInstruction.length > 6000)) {
    return res.status(400).json({
      available: false,
      error: 'Field "systemInstruction" must be a string up to 6,000 characters.',
    });
  }

  if (tools !== undefined && (!Array.isArray(tools) || tools.length > 5)) {
    return res.status(400).json({
      available: false,
      error: 'Field "tools" must be an array with at most 5 tool declarations.',
    });
  }

  try {
    if (!genAI) {
      return res.json({
        available: false,
        reason: 'default_llm_router_unconfigured',
      });
    }

    const response = await Promise.race([
      genAI.models.generateContent({
        model: requestedModel,
        contents,
        config: {
          ...(systemInstruction ? { systemInstruction } : {}),
          ...(Array.isArray(tools) && tools.length > 0 ? { tools } : {}),
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('LLM router timeout')), 12000)
      ),
    ]);

    return res.json({
      available: true,
      model: requestedModel,
      text: response.text || '',
      functionCalls: response.functionCalls || [],
      candidateContent: response.candidates?.[0]?.content || null,
    });
  } catch (error: any) {
    console.error('Stateless LLM router error:', error?.name || 'Error');
    return res.json({
      available: false,
      reason: 'llm_router_error',
    });
  }
});

// ----------------- TYPED MCP SERVER: AI VERICHECK ----------------- //
app.get('/api/mcp/vericheck', (_req: Request, res: Response) => {
  res.json({
    protocolVersion: '2025-03-26',
    transport: 'streamable-http-jsonrpc',
    serverInfo: {
      name: 'thrifty-vericheck-mcp',
      version: '1.0.0',
    },
    privacyBoundary: 'proprietary_scoring_and_archives_kept_server_side',
    tools: VERICHECK_MCP_TOOLS,
  });
});

app.post('/api/mcp/vericheck', (req: Request, res: Response) => {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return res.status(400).json({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid JSON-RPC Request.' },
    });
  }

  const { jsonrpc, id = null, method, params = {} } = req.body as Record<string, any>;
  if (jsonrpc !== '2.0' || typeof method !== 'string') {
    return res.status(400).json({
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Valid JSON-RPC 2.0 request required.' },
    });
  }

  if (method === 'initialize') {
    return res.json({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2025-03-26',
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: 'thrifty-vericheck-mcp',
          version: '1.0.0',
        },
      },
    });
  }

  if (method === 'tools/list') {
    return res.json({
      jsonrpc: '2.0',
      id,
      result: {
        tools: VERICHECK_MCP_TOOLS,
      },
    });
  }

  if (method === 'tools/call') {
    const toolName = String(params?.name || '');
    const args = params?.arguments;
    if (!args || typeof args !== 'object' || Array.isArray(args)) {
      return res.status(400).json({
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: 'Tool arguments must be a JSON object.' },
      });
    }

    let structuredContent: Record<string, any> | null = null;

    if (toolName === 'verify_serial_archive') {
      const brandArg = boundedString(args.brand, 80);
      const serialArg = boundedString(args.serialCode, 80);
      if (!brandArg || !serialArg) {
        return res.status(400).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32602,
            message: 'Parameters "brand" and "serialCode" (1–80 chars) are required.',
          },
        });
      }
      structuredContent = verifySerialInProprietaryArchive(brandArg, serialArg);
    } else if (toolName === 'inspect_authenticity_certificate') {
      const queryArg = boundedString(args.query, 160);
      if (!queryArg) {
        return res.status(400).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32602,
            message: 'Parameter "query" (1–160 chars) is required.',
          },
        });
      }
      structuredContent = inspectCatalogCertificateProprietary(marketplaceItems, queryArg);
    } else if (toolName === 'score_authenticity_signals') {
      const check = validateScoreSignalsInput(args);
      if (!check.ok) {
        return res.status(400).json({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32602,
            message: check.error,
          },
        });
      }
      structuredContent = scoreProprietaryAuthenticitySignals(check.data);
    } else {
      return res.status(400).json({
        jsonrpc: '2.0',
        id,
        error: {
          code: -32601,
          message: `Unknown VeriCheck MCP tool: ${toolName.slice(0, 64)}`,
        },
      });
    }

    return res.json({
      jsonrpc: '2.0',
      id,
      result: {
        content: [
          {
            type: 'text',
            text: JSON.stringify(structuredContent),
          },
        ],
        structuredContent,
        isError: false,
      },
    });
  }

  return res.status(400).json({
    jsonrpc: '2.0',
    id,
    error: {
      code: -32601,
      message: `Unsupported MCP method: ${String(method).slice(0, 64)}`,
    },
  });
});

// Global error fallback so raw stack traces are never returned to clients
app.use((_err: any, _req: Request, res: Response, _next: NextFunction) => {
  res.status(500).json({ error: 'Internal server error.' });
});

// Second-origin Peer Server (Atelier Provenance on port 3001 with CORS enabled)
function startPeerOriginServer() {
  const peerApp = express();
  peerApp.disable('x-powered-by');
  peerApp.use(express.json({ limit: '1mb' }));
  peerApp.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
      return res.status(400).json({ error: 'Malformed JSON request payload.' });
    }
    next(err);
  });
  peerApp.use(publicCorsMiddleware);

  peerApp.get(['/agent-manifest.json', '/.well-known/agent-manifest.json'], (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.json(buildPeerManifest(PEER_LOCAL_ORIGIN));
  });

  peerApp.get('/agent-network.json', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.json(PEER_ATELIER_NETWORK);
  });

  peerApp.get(['/agent-network.hocon', '/agent-network.conf'], (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/hocon; charset=utf-8');
    res.send(serializePeerNetworkToHocon());
  });

  peerApp.get('/api/peer-archives', (_req: Request, res: Response) => {
    res.json({
      origin: PEER_LOCAL_ORIGIN,
      networkId: PEER_ATELIER_NETWORK.network.id,
      records: PEER_ARCHIVE_RECORDS,
    });
  });

  peerApp.post('/api/verify-checklist', (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ error: 'Request body must be a JSON object.' });
    }
    const body = req.body as Record<string, any>;

    // Defense-in-depth: peer origin rejects requests carrying private cross-origin sly_data keys
    for (const privKey of PRIVATE_SLY_DATA_KEYS) {
      if (privKey in body) {
        return res.status(400).json({
          error: `Peer endpoint rejected private cross-origin sly_data field "${privKey}".`,
        });
      }
    }

    const title = boundedString(body.title, 180);
    const brand = boundedString(body.brand, 80);
    const category = boundedString(body.category, 80);
    if (!title || !brand || !category) {
      return res.status(400).json({
        error: 'Public catalog fields "title", "brand", and "category" are required.',
      });
    }

    const itemId = optionalBoundedString(body.itemId, 64, 'item');
    const condition = optionalBoundedString(body.condition, 80, 'Verified Pre-Owned');
    let score: number | undefined;
    if (body.authenticityScore !== undefined) {
      const parsedScore = Number(body.authenticityScore);
      if (!Number.isFinite(parsedScore) || parsedScore < 0 || parsedScore > 100) {
        return res.status(400).json({
          error: 'Parameter "authenticityScore" must be a number between 0 and 100.',
        });
      }
      score = parsedScore;
    }

    const report = executePeerSpecialistChecklist({
      itemId,
      title,
      brand,
      category,
      condition,
      authenticityScore: score,
    });
    res.json({
      ...report,
      peerOrigin: PEER_LOCAL_ORIGIN,
    });
  });

  peerApp.use((_err: any, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Peer server internal error.' });
  });

  const peerServer = peerApp.listen(PEER_PORT, '0.0.0.0', () => {
    console.log(`Peer Origin Server (atelier_provenance) listening on http://0.0.0.0:${PEER_PORT}`);
  });
  peerServer.on('error', (err: any) => {
    console.warn(`Peer Origin Server port ${PEER_PORT} notice:`, err?.message || err);
  });
}

// Vite middleware for dev or static serving for prod
async function startServer() {
  startPeerOriginServer();

  // Serve the Open Agentic Web static bundle (runtime/, agent-manifest.json,
  // thrifty.network.json, .well-known/, bridge/, site-actions.js, site.js) with the
  // public CORS headers above, in BOTH dev and production. Mounted before the Vite
  // middlewares / dist static handler so these files never fall through to the SPA
  // fallback, and Vite's own public/ copy is shadowed by this CORS-aware one.
  const publicDir = path.join(__dirname, 'public');
  app.use(express.static(publicDir, { fallthrough: true, index: false }));

  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Thrifty Server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
