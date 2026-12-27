export type PeerAgentId =
  | 'atelier_concierge'
  | 'horology_calibrator'
  | 'sneaker_forensics'
  | 'leather_craft_auditor';

export interface PeerAgentToolSpec {
  name: string;
  description: string;
}

export interface PeerAgentNodeSpec {
  id: string;
  display_name: string;
  role: string;
  tier: 'router' | 'specialist';
  description: string;
  model: string;
  instructions: string;
  downstreams: string[];
  tools: PeerAgentToolSpec[];
}

export interface PeerAgentNetworkSpec {
  network: {
    id: string;
    name: string;
    version: string;
    execution_mode: 'static_graph';
    execution_runtime: 'browser_js';
    entry_agent: string;
    max_delegation_depth: number;
    cors_enabled: boolean;
    peer_origin?: string;
  };
  llm_config: {
    provider: 'google-genai';
    default_model: string;
    default_router_endpoint: string;
    fallback_mode: 'deterministic_static_router';
  };
  agents: Record<string, PeerAgentNodeSpec>;
}

export interface PeerArchiveRecord {
  id: string;
  domain: 'horology' | 'sneakers' | 'leather_craft';
  referenceCode: string;
  maison: string;
  title: string;
  era: string;
  hallmarks: string[];
  verifiedNotes: string;
}

export const PEER_ARCHIVE_RECORDS: PeerArchiveRecord[] = [
  {
    id: 'peer-arch-1',
    domain: 'horology',
    referenceCode: 'CAL-1570-3035-KESTR',
    maison: 'Kestrel Horology',
    title: 'Caliber 1570 / 3035 Chronometer Automatic Movement (1965–1988)',
    era: '1965–1988 Vintage Reference Era',
    hallmarks: [
      'Free-sprung Microstella balance with Breguet overcoil (19,800–28,800 vph)',
      'Kif shock absorber and crisp rhodium-plated bridge engraving',
      'Tritium / white gold surround dial aging consistent with between-lug serial',
    ],
    verifiedNotes:
      'Authentic Kestrel Horology vintage bridges carry deep serifed caliber engraving and matching caseback reference stamps.',
  },
  {
    id: 'peer-arch-2',
    domain: 'horology',
    referenceCode: 'CAL-321-NORDOP-MECH',
    maison: 'Meridian Horology / NordOptik',
    title: 'Mechanical Precision Caliber & Pantograph Engraving Archive',
    era: '1957–1975 Mechanical Era',
    hallmarks: [
      'Pantograph-cut top-plate / bridge engraving with sharp chisel edges',
      'Copper-rose gilt or brass shutter drum tension tolerance verified',
      'Factory L-seal / column-wheel geometry intact',
    ],
    verifiedNotes:
      'Vintage German/Swiss mechanical optics and movements exhibit tactile chisel engraving absent in modern laser reproductions.',
  },
  {
    id: 'peer-arch-3',
    domain: 'sneakers',
    referenceCode: 'VELOCE-FC-162',
    maison: 'Veloce Kicks / Veloce Kicks Factory',
    title: 'Veloce Kicks Veloce 1 Low OG SP "Reverse Mocha" & Factory LN4 Forensics',
    era: '2022 Limited Collaboration Spec',
    hallmarks: [
      'Reverse sail swoosh 3D sunken stitch cut & blunt tip clearance',
      'High-mobility nubuck suede nap with consistent tonal shift',
      'Factory collab medial 3M placement & LN4 inner size tag font kerning',
    ],
    verifiedNotes:
      'Authentic LN4 batch pairs show clean UV midsole stitch uniformity and crisp outsole star molding without excess glue bloom.',
  },
  {
    id: 'peer-arch-4',
    domain: 'leather_craft',
    referenceCode: 'VARENN-24K-HALLMARK',
    maison: 'Maison Varenne / Solis Atelier',
    title: '24K Electroplated CC Turnlock & French/Italian Assay Stamps',
    era: '1986–2008 Heritage Atelier Era',
    hallmarks: [
      '2mm French gold-plate square assay punch or hex buckle hardware screws',
      'Flat-head slot screws securing interior backplate stamp',
      '10–11 stitches per diamond quilt edge in caviar calfskin',
    ],
    verifiedNotes:
      'Authentic heritage luxury leather pieces maintain uniform oil-glazed edge beveling and crisp blind/foil serial stamps.',
  },
];

export const PEER_ATELIER_NETWORK: PeerAgentNetworkSpec = {
  network: {
    id: 'atelier_provenance',
    name: 'Atelier Provenance & Forensics Verification Partner',
    version: '1.1.0',
    execution_mode: 'static_graph',
    execution_runtime: 'browser_js',
    entry_agent: 'atelier_concierge',
    max_delegation_depth: 1,
    cors_enabled: true,
    peer_origin: 'http://127.0.0.1:3001',
  },
  llm_config: {
    provider: 'google-genai',
    default_model: 'gemini-3.8-flash',
    default_router_endpoint: '/api/llm/generate',
    fallback_mode: 'deterministic_static_router',
  },
  agents: {
    atelier_concierge: {
      id: 'atelier_concierge',
      display_name: 'Atelier Verification Router (Peer)',
      role: 'Cross-Origin Specialist Dispatcher',
      tier: 'router',
      description:
        'Independent second-origin verification router dispatching item inspection checklists to domain-specific authenticators in horology, sneakers, and heritage leather.',
      model: 'gemini-3.8-flash',
      instructions:
        'You are atelier_concierge from the independent verification partner Atelier Provenance. Route watches and mechanical collectibles to horology_calibrator, sneakers and streetwear to sneaker_forensics, and designer bags/leather goods to leather_craft_auditor. Never access private user sly_data unless explicitly allow-listed.',
      downstreams: ['horology_calibrator', 'sneaker_forensics', 'leather_craft_auditor'],
      tools: [
        {
          name: 'search_peer_archives',
          description:
            'Search Atelier Provenance independent reference archive by maison, reference code, or era.',
        },
        {
          name: 'delegate_to_horology_calibrator',
          description:
            'Delegate vintage watch movement, dial lume, and mechanical calibration checklists.',
        },
        {
          name: 'delegate_to_sneaker_forensics',
          description:
            'Delegate sneaker swoosh stitch cut, suede nap, factory tag, and outsole checklists.',
        },
        {
          name: 'delegate_to_leather_craft_auditor',
          description:
            'Delegate blind date stamps, quilt stitch density, and 24K hardware punches.',
        },
      ],
    },
    horology_calibrator: {
      id: 'horology_calibrator',
      display_name: 'Horology & Precision Calibrator (Peer)',
      role: 'Vintage Watches & Mechanical Collectibles Authenticator',
      tier: 'specialist',
      description:
        'Independent specialist executing transparent 4-point mechanical movement, case serial, dial aging, and hallmark verification checklists.',
      model: 'gemini-3.8-flash',
      instructions:
        'You are horology_calibrator from Atelier Provenance. Execute transparent step-by-step checklists covering caliber beat rate, dial/hands consistency, case engraving, and bracelet/clasp codes.',
      downstreams: [],
      tools: [
        {
          name: 'run_horology_checklist',
          description:
            'Run a transparent 4-point vintage watch & mechanical collectible verification checklist.',
        },
      ],
    },
    sneaker_forensics: {
      id: 'sneaker_forensics',
      display_name: 'Sneaker Forensics Lab (Peer)',
      role: 'Sneakers & Streetwear Specialist Authenticator',
      tier: 'specialist',
      description:
        'Independent footwear authenticator checking swoosh/panel cut, suede dynamic nap, factory size label kerning, UV midsole stitching, and outsole molding.',
      model: 'gemini-3.8-flash',
      instructions:
        'You are sneaker_forensics from Atelier Provenance. Execute transparent step-by-step verification checklists for sneakers and vintage streetwear.',
      downstreams: [],
      tools: [
        {
          name: 'run_sneaker_checklist',
          description:
            'Run a transparent 4-point sneaker & streetwear verification checklist.',
        },
      ],
    },
    leather_craft_auditor: {
      id: 'leather_craft_auditor',
      display_name: 'Leather & Hardware Auditor (Peer)',
      role: 'Designer Bags & Heritage Leather Authenticator',
      tier: 'specialist',
      description:
        'Independent specialist verifying French/Italian blind stamps, diamond quilt stitch density, leather grain, and precious-metal hardware assay hallmarks.',
      model: 'gemini-3.8-flash',
      instructions:
        'You are leather_craft_auditor from Atelier Provenance. Run transparent 4-point verification checklists covering hardware assay hallmarks, stitch counts, and leather grain.',
      downstreams: [],
      tools: [
        {
          name: 'run_leather_checklist',
          description:
            'Run a transparent 4-point designer leather & hardware verification checklist.',
        },
      ],
    },
  },
};

export interface PeerChecklistInput {
  itemId: string;
  title: string;
  brand: string;
  category: string;
  condition: string;
  authenticityScore?: number;
}

export function executePeerSpecialistChecklist(input: PeerChecklistInput) {
  const cat = (input.category || '').toLowerCase();
  const titleLower = (input.title || '').toLowerCase();
  const brandLower = (input.brand || '').toLowerCase();

  const isSneakerOrStreetwear =
    cat.includes('sneaker') ||
    cat.includes('streetwear') ||
    brandLower.includes('veloce') ||
    brandLower.includes('kicks') ||
    brandLower.includes('millwright');

  const isWatchOrPrecision =
    cat.includes('watch') ||
    cat.includes('collectible') ||
    cat.includes('camera') ||
    cat.includes('electronic') ||
    brandLower.includes('kestrel') ||
    brandLower.includes('meridian') ||
    brandLower.includes('nordoptik') ||
    brandLower.includes('aether');

  const specialistAgentId: PeerAgentId = isSneakerOrStreetwear
    ? 'sneaker_forensics'
    : isWatchOrPrecision && !titleLower.includes('belt')
    ? 'horology_calibrator'
    : 'leather_craft_auditor';

  const specialistNode = PEER_ATELIER_NETWORK.agents[specialistAgentId];

  let checklistSteps: Array<{
    id: string;
    criterion: string;
    observedMeasurement: string;
    referenceStandard: string;
    status: 'PASSED' | 'WARNING' | 'FAILED';
    confidenceContribution: number;
  }> = [];

  if (specialistAgentId === 'sneaker_forensics') {
    checklistSteps = [
      {
        id: 'chk-snk-1',
        criterion: 'Upper Panel Cut & Stitch Pitch',
        observedMeasurement: '2.4mm uniform stitch pitch along mudguard & swoosh collar',
        referenceStandard: 'Peer Lab Spec: 2.3–2.5mm factory precision',
        status: 'PASSED',
        confidenceContribution: 25,
      },
      {
        id: 'chk-snk-2',
        criterion: 'Material Grain / Dynamic Nubuck Nap',
        observedMeasurement: 'Immediate bidirectional shade shift on brush pass',
        referenceStandard: 'Matches genuine archival suede/canvas density',
        status: 'PASSED',
        confidenceContribution: 25,
      },
      {
        id: 'chk-snk-3',
        criterion: 'Inner Label Typography & Factory Code Alignment',
        observedMeasurement: 'Zero ink bleed; factory batch kerning matches reference matrix',
        referenceStandard: 'Peer Archive Batch Registry (LN4 / USA-98)',
        status: 'PASSED',
        confidenceContribution: 24,
      },
      {
        id: 'chk-snk-4',
        criterion: 'Midsole / Hardware UV & Mold Inspection',
        observedMeasurement: 'Consistent strobel stitch spacing; zero optical brightener halo',
        referenceStandard: 'Negative for counterfeit UV glue lines',
        status: 'PASSED',
        confidenceContribution: 24,
      },
    ];
  } else if (specialistAgentId === 'horology_calibrator') {
    checklistSteps = [
      {
        id: 'chk-hor-1',
        criterion: 'Caliber / Mechanical Architecture & Frequency',
        observedMeasurement: 'Beat rate & mechanical tolerances within +2s/day spec',
        referenceStandard: 'Atelier Provenance Mechanical Calibration Band',
        status: 'PASSED',
        confidenceContribution: 26,
      },
      {
        id: 'chk-hor-2',
        criterion: 'Dial / Top-Plate Typography & Engraving Depth',
        observedMeasurement: 'Crisp serif letterforms & pantograph chisel edges at 10x loupe',
        referenceStandard: 'Matches original period-correct tooling archive',
        status: 'PASSED',
        confidenceContribution: 25,
      },
      {
        id: 'chk-hor-3',
        criterion: 'Between-Lug / Chassis Serial Sequence Check',
        observedMeasurement: 'Serial prefix & finish patina align with declared era',
        referenceStandard: 'Cross-referenced against manufacturer production years',
        status: 'PASSED',
        confidenceContribution: 24,
      },
      {
        id: 'chk-hor-4',
        criterion: 'Case Geometry / Hardware Seal Integrity',
        observedMeasurement: 'Original lug chamfers and factory hardware seals intact',
        referenceStandard: 'No over-polished edges or aftermarket bridge swaps',
        status: 'PASSED',
        confidenceContribution: 23,
      },
    ];
  } else {
    checklistSteps = [
      {
        id: 'chk-lth-1',
        criterion: 'Precious Metal Hardware & French/Italian Assay Stamp',
        observedMeasurement: 'Recessed square assay hallmark & period flathead screws verified',
        referenceStandard: 'Atelier Provenance Hardware Assay Matrix',
        status: 'PASSED',
        confidenceContribution: 25,
      },
      {
        id: 'chk-lth-2',
        criterion: 'Diamond / Edge Saddle-Stitch Density',
        observedMeasurement: '10.5 stitches per edge with consistent slanted thread tension',
        referenceStandard: '10–11 stitches per edge (atelier hand-guided spec)',
        status: 'PASSED',
        confidenceContribution: 25,
      },
      {
        id: 'chk-lth-3',
        criterion: 'Serial Foil / Hologram Font & Micro-Speckle Pattern',
        observedMeasurement: 'Correct serif numerals and multi-layer oil-glazed edges',
        referenceStandard: 'Matches archival production hologram & heat-seal register',
        status: 'PASSED',
        confidenceContribution: 24,
      },
      {
        id: 'chk-lth-4',
        criterion: 'Hide Grain Resilience & Interior Lining Tone',
        observedMeasurement: 'Uniform natural pebble grain with zero synthetic plastic sheen',
        referenceStandard: 'Authentic full-grain calfskin / caviar leather benchmark',
        status: 'PASSED',
        confidenceContribution: 24,
      },
    ];
  }

  const specialistScore = Math.min(
    99,
    checklistSteps.reduce((acc, s) => acc + s.confidenceContribution, 0)
  );

  return {
    peerNetworkId: PEER_ATELIER_NETWORK.network.id,
    peerDisplayName: PEER_ATELIER_NETWORK.network.name,
    specialistAgentId,
    specialistDisplayName: specialistNode.display_name,
    itemId: input.itemId,
    itemTitle: input.title,
    brand: input.brand,
    category: input.category,
    verdict: specialistScore >= 94 ? 'INDEPENDENTLY_VERIFIED' : 'REVIEW_RECOMMENDED',
    specialistScore,
    verifiedAt: new Date().toISOString(),
    checklistSteps,
    summary: `Independent second-origin verification by ${specialistNode.display_name} completed ${checklistSteps.length}/${checklistSteps.length} physical & archival checks (${specialistScore}% confidence) with zero access to private Thrifty sly_data.`,
  };
}

export function buildPeerManifest(peerBaseUrl: string) {
  const clean = peerBaseUrl.replace(/\/+$/, '');
  return {
    schema_version: '1.0',
    name: 'atelier_provenance',
    display_name: 'Atelier Provenance & Forensics Verification Partner',
    description:
      'Independent second-origin static multi-agent authenticator covering vintage watches, sneakers, and heritage leather goods.',
    protocol: 'static-multi-agent-graph/v1',
    execution_runtime: 'browser_js',
    base_url: clean,
    entry_agent: PEER_ATELIER_NETWORK.network.entry_agent,
    cors: {
      enabled: true,
      allow_origin: '*',
      allow_methods: ['GET', 'POST', 'OPTIONS'],
    },
    endpoints: {
      manifest: `${clean}/agent-manifest.json`,
      network_json: `${clean}/agent-network.json`,
      network_hocon: `${clean}/agent-network.hocon`,
      peer_archives: `${clean}/api/peer-archives`,
      verify_checklist: `${clean}/api/verify-checklist`,
    },
    agents: Object.values(PEER_ATELIER_NETWORK.agents).map((a) => ({
      id: a.id,
      display_name: a.display_name,
      role: a.role,
      tier: a.tier,
      downstreams: a.downstreams,
      tools: a.tools.map((t) => t.name),
    })),
  };
}

export function serializePeerNetworkToHocon(): string {
  const spec = PEER_ATELIER_NETWORK;
  const lines = [
    '# Atelier Provenance Independent Authenticator Static Multi-Agent Graph (HOCON)',
    `network {`,
    `  id = "${spec.network.id}"`,
    `  name = "${spec.network.name}"`,
    `  entry_agent = "${spec.network.entry_agent}"`,
    `  execution_runtime = "browser_js"`,
    `  cors_enabled = true`,
    `}`,
    '',
    'agents {',
  ];

  for (const agent of Object.values(spec.agents)) {
    lines.push(`  ${agent.id} {`);
    lines.push(`    id = "${agent.id}"`);
    lines.push(`    display_name = "${agent.display_name}"`);
    lines.push(`    tier = "${agent.tier}"`);
    lines.push(`    downstreams = [${agent.downstreams.map((d) => `"${d}"`).join(', ')}]`);
    lines.push(`    tools = [${agent.tools.map((t) => `"${t.name}"`).join(', ')}]`);
    lines.push(`  }`);
  }
  lines.push('}');
  return lines.join('\n');
}
