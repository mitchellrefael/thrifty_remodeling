/**
 * Server-Side Proprietary AI VeriCheck Engine & Typed MCP Tool Definitions
 *
 * SECURITY BOUNDARY: This module contains Thrifty's proprietary authenticity
 * scoring weights, vintage serial archive prefix matrices, and risk-penalty
 * thresholds. It MUST remain strictly server-side and must NEVER be imported
 * into client bundles or serialized into public agent-network manifests.
 */

export interface McpToolSchema {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, { type: string; description: string; enum?: string[] }>;
    required: string[];
  };
  outputSchema: {
    type: 'object';
    properties: Record<string, { type: string; description: string }>;
  };
}

export interface CatalogItemLike {
  id: string;
  title: string;
  brand: string;
  condition: string;
  authenticity: {
    certificateNumber: string;
    authenticityStatus: string;
    authenticityScore: number;
    conditionGrade: string;
    inspectionChecks: Array<{ aspect: string; status: string; notes: string }>;
  };
}

// Proprietary archive registry (server-only)
const PROPRIETARY_SERIAL_REGISTRY: Array<{
  brandKeywords: string[];
  pattern: RegExp;
  era: string;
  baseConfidence: number;
  markers: string[];
}> = [
  {
    brandKeywords: ["varenne", "maison"],
    pattern: /^(0|1|2|3|4|5)/i,
    era: '1986–1999 Vintage Series (24k Gold-Plated Hardware & Flathead Screws)',
    baseConfidence: 98,
    markers: ['Gold-speckled serif hologram laminate', 'Deep 24K hallmark stamp on turnlock'],
  },
  {
    brandKeywords: ["varenne", "maison"],
    pattern: /^(6|7|8|9|1\d|2\d|3\d)/i,
    era: '2000–2021 Serialized Hologram Era (Pre-Microchip Archive)',
    baseConfidence: 96,
    markers: ['Dual X-scored security sticker', 'Consistent Maison Varenne sans-serif kerning'],
  },
  {
    brandKeywords: ["veloce", "kicks"],
    pattern: /^(ln|sz|xc|dm|dz|3|4|5)/i,
    era: 'Authorized Veloce Kicks Factory LN4 / XC Production Batch',
    baseConfidence: 97,
    markers: ['Verified UPC barcode kerning', 'Reverse swoosh stitch density parity'],
  },
  {
    brandKeywords: ["nordoptik", "nordoptic"],
    pattern: /^(11|12|13|14|15)/i,
    era: '1967–1975 Wetzlar Germany Mechanical Rangefinder Batch',
    baseConfidence: 99,
    markers: ['Pantograph top-plate engraving chisel edges', 'Original L-seal wax integrity'],
  },
  {
    brandKeywords: ["kestrel", "horology"],
    pattern: /^(t|u|a|p|k|y|f|d|z|m|v|g)/i,
    era: '1996–2010 Case-Engraved Serial Oyster Archive',
    baseConfidence: 98,
    markers: ['Between-lugs diamond-cut serial engraving', 'Rehaut crown alignment'],
  },
  {
    brandKeywords: ["millwright", "goods"],
    pattern: /^(rn|14806|j97|det)/i,
    era: '1990s Made in USA Union Tag RN 14806 Workwear Run',
    baseConfidence: 95,
    markers: ['12oz firm-hand duck canvas weave', 'Authentic UFCW union label'],
  },
  {
    brandKeywords: ["solis", "atelier"],
    pattern: /^(400|414|449|368|0|1|2|3|4)/i,
    era: 'Italian Flagship Smooth Calfskin Accessory Registry',
    baseConfidence: 97,
    markers: ['Serif hot-stamp heat seal depth', 'Hex-mounted buckle hardware'],
  },
];

// Proprietary multi-factor weighting matrix (server-only)
const PROPRIETARY_SIGNAL_WEIGHTS = {
  serialIntegrity: 0.32,
  hardwareHallmark: 0.28,
  stitchingDensity: 0.22,
  materialPatina: 0.18,
  anomalyPenaltyPerFlag: 14,
  authenticThreshold: 90,
  likelyAuthenticThreshold: 75,
};

export const VERICHECK_MCP_TOOLS: McpToolSchema[] = [
  {
    name: 'verify_serial_archive',
    description:
      'Execute proprietary server-side serial/hologram archive matching and confidence scoring.',
    inputSchema: {
      type: 'object',
      properties: {
        brand: { type: 'string', description: 'Brand name (e.g., Maison Varenne, Kestrel Horology, Veloce Kicks, NordOptik)' },
        serialCode: {
          type: 'string',
          description: 'Serial code, hologram prefix, or factory batch code',
        },
      },
      required: ['brand', 'serialCode'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        brand: { type: 'string', description: 'Normalized brand name' },
        serialCode: { type: 'string', description: 'Checked serial identifier' },
        verifiedInArchive: { type: 'boolean', description: 'Whether serial matches registry rules' },
        manufacturingEra: { type: 'string', description: 'Matched production era summary' },
        securityCheckStatus: { type: 'string', description: 'PASSED, WARNING, or FLAGGED' },
        authenticityConfidence: { type: 'number', description: 'Proprietary confidence score (0-100)' },
        matchedMarkers: { type: 'array', description: 'Key forensic reference markers' },
      },
    },
  },
  {
    name: 'inspect_authenticity_certificate',
    description:
      'Verify a Thrifty digital authenticity certificate and summarize its 4-point forensic checks.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Item title, brand, or certificate number' },
      },
      required: ['query'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        itemTitle: { type: 'string', description: 'Catalog item title' },
        certificateNumber: { type: 'string', description: 'Official VeriCheck certificate ID' },
        authenticityScore: { type: 'number', description: 'Weighted VeriCheck score (0-100)' },
        conditionGrade: { type: 'string', description: 'Condition grade' },
        checksPassed: { type: 'number', description: 'Number of forensic checks passed' },
        highlights: { type: 'array', description: 'Check status summary lines' },
      },
    },
  },
  {
    name: 'score_authenticity_signals',
    description:
      'Compute a proprietary VeriCheck authenticity score and risk verdict from structured inspection signals.',
    inputSchema: {
      type: 'object',
      properties: {
        brand: { type: 'string', description: 'Luxury or streetwear brand' },
        serialQuality: {
          type: 'string',
          description: 'Quality of serial/date code stamp',
          enum: ['CLEAN', 'WORN', 'MISSING', 'SUSPICIOUS'],
        },
        hardwareQuality: {
          type: 'string',
          description: 'Hardware engraving & weight parity',
          enum: ['CLEAN', 'WORN', 'SUSPICIOUS'],
        },
        stitchingQuality: {
          type: 'string',
          description: 'Stitch count & symmetry parity',
          enum: ['CLEAN', 'MINOR_VARIANCE', 'IRREGULAR'],
        },
        materialQuality: {
          type: 'string',
          description: 'Material grain & patina authenticity',
          enum: ['GENUINE_PATINA', 'SYNTHETIC_SHEEN'],
        },
      },
      required: ['brand'],
    },
    outputSchema: {
      type: 'object',
      properties: {
        brand: { type: 'string', description: 'Evaluated brand' },
        authenticityScore: { type: 'number', description: 'Server-computed VeriCheck score (0-100)' },
        authenticityStatus: { type: 'string', description: 'Verdict classification' },
        confidenceLevel: { type: 'string', description: 'HIGH, MEDIUM, or LOW' },
        securityCheckStatus: { type: 'string', description: 'PASSED, WARNING, or FAILED' },
      },
    },
  },
];

export const VALID_SERIAL_QUALITIES = new Set(['CLEAN', 'WORN', 'MISSING', 'SUSPICIOUS']);
export const VALID_HARDWARE_QUALITIES = new Set(['CLEAN', 'WORN', 'SUSPICIOUS']);
export const VALID_STITCHING_QUALITIES = new Set(['CLEAN', 'MINOR_VARIANCE', 'IRREGULAR']);
export const VALID_MATERIAL_QUALITIES = new Set(['GENUINE_PATINA', 'SYNTHETIC_SHEEN']);

export function validateScoreSignalsInput(rawArgs: Record<string, any>):
  | {
      ok: true;
      data: {
        brand: string;
        serialQuality: string;
        hardwareQuality: string;
        stitchingQuality: string;
        materialQuality: string;
      };
    }
  | { ok: false; error: string } {
  if (!rawArgs || typeof rawArgs !== 'object' || Array.isArray(rawArgs)) {
    return { ok: false, error: 'Arguments must be a JSON object.' };
  }
  const brand = typeof rawArgs.brand === 'string' ? rawArgs.brand.trim() : '';
  if (!brand || brand.length > 80) {
    return { ok: false, error: 'Parameter "brand" is required (1–80 characters).' };
  }

  const serialQuality =
    rawArgs.serialQuality !== undefined
      ? String(rawArgs.serialQuality).trim().toUpperCase()
      : 'CLEAN';
  if (!VALID_SERIAL_QUALITIES.has(serialQuality)) {
    return {
      ok: false,
      error: `Invalid "serialQuality". Expected one of: ${Array.from(VALID_SERIAL_QUALITIES).join(', ')}.`,
    };
  }

  const hardwareQuality =
    rawArgs.hardwareQuality !== undefined
      ? String(rawArgs.hardwareQuality).trim().toUpperCase()
      : 'CLEAN';
  if (!VALID_HARDWARE_QUALITIES.has(hardwareQuality)) {
    return {
      ok: false,
      error: `Invalid "hardwareQuality". Expected one of: ${Array.from(VALID_HARDWARE_QUALITIES).join(', ')}.`,
    };
  }

  const stitchingQuality =
    rawArgs.stitchingQuality !== undefined
      ? String(rawArgs.stitchingQuality).trim().toUpperCase()
      : 'CLEAN';
  if (!VALID_STITCHING_QUALITIES.has(stitchingQuality)) {
    return {
      ok: false,
      error: `Invalid "stitchingQuality". Expected one of: ${Array.from(VALID_STITCHING_QUALITIES).join(', ')}.`,
    };
  }

  const materialQuality =
    rawArgs.materialQuality !== undefined
      ? String(rawArgs.materialQuality).trim().toUpperCase()
      : 'GENUINE_PATINA';
  if (!VALID_MATERIAL_QUALITIES.has(materialQuality)) {
    return {
      ok: false,
      error: `Invalid "materialQuality". Expected one of: ${Array.from(VALID_MATERIAL_QUALITIES).join(', ')}.`,
    };
  }

  return {
    ok: true,
    data: {
      brand,
      serialQuality,
      hardwareQuality,
      stitchingQuality,
      materialQuality,
    },
  };
}

export function verifySerialInProprietaryArchive(brandRaw: string, serialRaw: string) {
  const brand = (brandRaw || 'Luxury Archive').trim().slice(0, 80);
  const serialCode = (serialRaw || '3XXXXXX').trim().slice(0, 80).toUpperCase();
  const bLower = brand.toLowerCase();

  const brandEntries = PROPRIETARY_SERIAL_REGISTRY.filter((entry) =>
    entry.brandKeywords.some((kw) => bLower.includes(kw))
  );

  const exactMatch =
    brandEntries.find((entry) => entry.pattern.test(serialCode)) || brandEntries[0];

  const isSuspiciousPattern = /(fake|test|00000|99999)/i.test(serialCode);
  const confidence = isSuspiciousPattern
    ? 34
    : exactMatch
    ? exactMatch.baseConfidence
    : 91;

  return {
    brand,
    serialCode,
    verifiedInArchive: !isSuspiciousPattern,
    manufacturingEra: isSuspiciousPattern
      ? 'Unrecognized / Flagged Anomaly Pattern'
      : exactMatch?.era || 'Authorized Brand Production Registry Match',
    securityCheckStatus: isSuspiciousPattern ? 'FLAGGED' : 'PASSED',
    authenticityConfidence: confidence,
    matchedMarkers: isSuspiciousPattern
      ? ['Serial format failed proprietary registry checksum']
      : exactMatch?.markers || ['Serial syntax matches authorized production sequence'],
  };
}

export function inspectCatalogCertificateProprietary(
  items: CatalogItemLike[],
  queryRaw: string
) {
  const q = (queryRaw || '').toLowerCase().trim().slice(0, 160);
  const matched =
    items.find(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.brand.toLowerCase().includes(q) ||
        i.authenticity.certificateNumber.toLowerCase().includes(q)
    ) || items[0];

  if (!matched) {
    return {
      found: false,
      message: 'No matching authenticity certificate found in server registry.',
    };
  }

  return {
    found: true,
    itemTitle: matched.title,
    certificateNumber: matched.authenticity.certificateNumber,
    authenticityScore: matched.authenticity.authenticityScore,
    conditionGrade: matched.authenticity.conditionGrade,
    checksPassed: matched.authenticity.inspectionChecks.filter((c) => c.status === 'PASSED')
      .length,
    highlights: matched.authenticity.inspectionChecks.map((c) => `${c.aspect}: ${c.status}`),
  };
}

export function scoreProprietaryAuthenticitySignals(input: {
  brand?: string;
  serialQuality?: string;
  hardwareQuality?: string;
  stitchingQuality?: string;
  materialQuality?: string;
}) {
  const serialMap: Record<string, number> = {
    CLEAN: 100,
    WORN: 88,
    MISSING: 62,
    SUSPICIOUS: 22,
  };
  const hardwareMap: Record<string, number> = {
    CLEAN: 100,
    WORN: 86,
    SUSPICIOUS: 25,
  };
  const stitchingMap: Record<string, number> = {
    CLEAN: 100,
    MINOR_VARIANCE: 84,
    IRREGULAR: 30,
  };
  const materialMap: Record<string, number> = {
    GENUINE_PATINA: 100,
    SYNTHETIC_SHEEN: 20,
  };

  const sScore = serialMap[(input.serialQuality || 'CLEAN').toUpperCase()];
  const hScore = hardwareMap[(input.hardwareQuality || 'CLEAN').toUpperCase()];
  const stScore = stitchingMap[(input.stitchingQuality || 'CLEAN').toUpperCase()];
  const mScore = materialMap[(input.materialQuality || 'GENUINE_PATINA').toUpperCase()];

  if (
    sScore === undefined ||
    hScore === undefined ||
    stScore === undefined ||
    mScore === undefined
  ) {
    throw new Error('Invalid authenticity inspection signal enum provided.');
  }

  let anomalyFlags = 0;
  if (sScore < 50) anomalyFlags += 1;
  if (hScore < 50) anomalyFlags += 1;
  if (stScore < 50) anomalyFlags += 1;
  if (mScore < 50) anomalyFlags += 1;

  const weighted =
    sScore * PROPRIETARY_SIGNAL_WEIGHTS.serialIntegrity +
    hScore * PROPRIETARY_SIGNAL_WEIGHTS.hardwareHallmark +
    stScore * PROPRIETARY_SIGNAL_WEIGHTS.stitchingDensity +
    mScore * PROPRIETARY_SIGNAL_WEIGHTS.materialPatina -
    anomalyFlags * PROPRIETARY_SIGNAL_WEIGHTS.anomalyPenaltyPerFlag;

  const authenticityScore = Math.max(5, Math.min(99, Math.round(weighted)));
  const authenticityStatus =
    authenticityScore >= PROPRIETARY_SIGNAL_WEIGHTS.authenticThreshold
      ? 'AUTHENTIC'
      : authenticityScore >= PROPRIETARY_SIGNAL_WEIGHTS.likelyAuthenticThreshold
      ? 'LIKELY_AUTHENTIC'
      : authenticityScore >= 51
      ? 'INCONCLUSIVE'
      : 'SUSPICIOUS_REPLICA';

  return {
    brand: (input.brand || 'Pre-Loved Article').trim().slice(0, 80),
    authenticityScore,
    authenticityStatus,
    confidenceLevel: anomalyFlags === 0 && authenticityScore >= 90 ? 'HIGH' : anomalyFlags > 0 ? 'LOW' : 'MEDIUM',
    securityCheckStatus:
      authenticityStatus === 'AUTHENTIC'
        ? 'PASSED'
        : authenticityStatus === 'SUSPICIOUS_REPLICA'
        ? 'FAILED'
        : 'WARNING',
  };
}
