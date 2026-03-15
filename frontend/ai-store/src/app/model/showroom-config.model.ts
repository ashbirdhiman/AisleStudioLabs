export interface ShowroomStoreConfig {
  name: string;
  url: string;
  logoUrl?: string;
}

export interface ShowroomAiInsights {
  tagline: string;
  themeName: string;
  brandCopy: string;
  palette: string[];
  featuredProductIds: string[];
}

export interface ShowroomProduct {
  id: string;
  title: string;
  url: string;
  imageUrl?: string;
  colorHex?: string;
}

export interface ShowroomConfig {
  store: ShowroomStoreConfig;
  products: ShowroomProduct[];
  aiInsights: ShowroomAiInsights;
}

export const DEFAULT_SHOWROOM_CONFIG: ShowroomConfig = {
  store: {
    name: 'Your Store',
    url: 'https://your-store.myshopify.com',
  },
  products: [],
  aiInsights: {
    tagline: 'Official Store',
    themeName: 'Modern Retail',
    brandCopy: 'Curated picks for every day shopping.',
    palette: ['#f5f0e8', '#ece7dd', '#d7c8af'],
    featuredProductIds: [],
  },
};
