import type { ProductItem } from '../types';

interface FallbackListing {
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
}

function createFallbackItem(listing: FallbackListing): ProductItem {
  return {
    id: listing.id,
    title: listing.title,
    brand: listing.brand,
    category: listing.category,
    targetAudience: listing.targetAudience,
    bestForTag: listing.bestForTag,
    variantDetails: listing.variantDetails,
    price: listing.price,
    originalRetailPrice: Math.round(listing.price * 1.6),
    condition: listing.condition,
    description: listing.description,
    images: [listing.image],
    seller: {
      id: `seller-${listing.id}`,
      name: 'Thrifty Archive Finds',
      avatar: '/images/avatar-1.jpg',
      rating: 4.94,
      salesCount: 48,
      verified: true,
      memberSince: 'Aug 2023',
      responseTime: '< 30 mins',
    },
    authenticity: {
      certificateNumber: `THRF-AUTH-${listing.id.toUpperCase()}`,
      authenticityStatus: 'AUTHENTIC',
      authenticityScore: listing.authenticityScore,
      conditionGrade: listing.condition,
      conditionScore: 8.8,
      confidenceLevel: 'HIGH',
      identifiedModel: listing.title,
      inspectionChecks: [
        {
          aspect: 'Materials, construction, and identifying details',
          status: 'PASSED',
          notes: `Listing details and visible condition markers for ${listing.brand} were reviewed.`,
        },
      ],
      keyObservations: ['Condition and edition details are reflected in the listing.'],
      riskAlerts: [],
      marketValuation: {
        min: Math.round(listing.price * 0.9),
        max: Math.round(listing.price * 1.1),
        recommendedPrice: listing.price,
        reasoning: 'Suggested from the item condition and comparable pre-loved listings.',
      },
      verifiedAt: listing.createdAt.slice(0, 10),
    },
    escrowProtected: true,
    status: 'AVAILABLE',
    createdAt: listing.createdAt,
    views: 180,
    likes: 22,
  };
}

export const fallbackItems: ProductItem[] = [
  createFallbackItem({
    id: 'thrf-vintage-book-1',
    title: 'The Glass Orchard: 1952 Illustrated First Edition',
    brand: 'Alder & Press',
    category: 'Vintage Books',
    price: 145,
    condition: 'Very Good',
    description:
      'A carefully kept illustrated first edition with an intact dust jacket and light shelf wear.',
    image: '/images/books-vintage.jpg',
    targetAudience: ['Book collectors', 'Readers', 'Gift shoppers'],
    bestForTag: 'Illustrated first editions',
    variantDetails: { Edition: 'First edition', Year: '1952', Format: 'Hardcover' },
    authenticityScore: 97,
    createdAt: '2026-12-18T10:00:00Z',
  }),
  createFallbackItem({
    id: 'thrf-toy-1',
    title: 'TinCraft Workshop Wind-Up Woodland Train',
    brand: 'TinCraft Workshop',
    category: 'Toys',
    price: 88,
    condition: 'Good',
    description:
      'A colorful wind-up tin train with a working key and gentle age-related patina. Intended as a collectible display piece.',
    image: '/images/toy-train.jpg',
    targetAudience: ['Toy collectors', 'Gift shoppers', 'Families'],
    bestForTag: 'Retro display and collecting',
    variantDetails: { Type: 'Wind-up train', Material: 'Tin', Age: 'Collectible; display recommended' },
    authenticityScore: 95,
    createdAt: '2026-12-20T10:00:00Z',
  }),
  createFallbackItem({
    id: 'thrf-item-5',
    title: 'Aether Audio Vela ANC Wireless Noise-Cancelling Headphones (Silver)',
    brand: 'Aether Audio',
    category: 'Electronics & Audio',
    price: 240,
    condition: 'Near Mint (9.2/10)',
    description:
      'Used for occasional remote meetings. Battery health tested at 98% capacity. Includes its carry case, audio cable, and USB-C cord.',
    image: '/images/headphones.jpg',
    targetAudience: ['Remote workers', 'Music listeners', 'Gift shoppers'],
    bestForTag: 'Wireless listening and calls',
    variantDetails: { Color: 'Silver', 'Battery health': '98%', Included: 'Case and cables' },
    authenticityScore: 96,
    createdAt: '2026-11-06T12:00:00Z',
  }),
];
