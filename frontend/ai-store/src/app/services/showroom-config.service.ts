import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, from, of, switchMap, tap } from 'rxjs';
import { getColor, getPalette } from 'colorthief';
import {
  DEFAULT_SHOWROOM_CONFIG,
  ShowroomAiInsights,
  ShowroomConfig,
  ShowroomProduct,
} from '../model/showroom-config.model';

interface ShopifyImage {
  src?: string;
}

interface ShopifySyncedProduct {
  id: number;
  title?: string;
  handle?: string;
  images?: ShopifyImage[];
}

interface ShopifyProductListResponse {
  count?: number;
  products?: ShopifySyncedProduct[];
}

interface ShowroomConfigResponse {
  store?: {
    name?: string;
    url?: string;
    logoUrl?: string;
  };
  products?: Array<{
    id?: string;
    title?: string;
    url?: string;
    imageUrl?: string;
    colorHex?: string;
  }>;
  aiInsights?: {
    tagline?: string;
    themeName?: string;
    brandCopy?: string;
    palette?: string[];
    featuredProductIds?: string[];
  };
}

export interface ShowroomRenderPlanPlacement {
  productId: string;
  zone: 'LEFT_WALL' | 'RIGHT_WALL' | 'BACK_WALL' | 'CENTER_TABLE';
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface ShowroomRenderPlanResponse {
  layoutIntent: string;
  summary: string;
  heroProductIds: string[];
  highlightProductIds: string[];
  placements: ShowroomRenderPlanPlacement[];
  generatedAt: string;
}

export interface ShowroomRenderPlanRequest {
  maxHeroProducts?: number;
  layoutDensity?: number;
  aisleSpacing?: number;
}

@Injectable({
  providedIn: 'root',
})
export class ShowroomConfigService {
  // Replace this with your storefront URL to generate proper product links and branding.
  private readonly storefrontUrl = 'https://your-store.myshopify.com';
  private readonly productsApiUrl = 'http://localhost:8080/api/v1/showroom/config';
  private readonly renderPlanApiUrl = 'http://localhost:8080/api/v1/showroom/render-plan';
  private currentRenderPlan: ShowroomRenderPlanResponse | null = null;

  constructor(private readonly http: HttpClient) {}

  getShowroomConfig(): Observable<ShowroomConfig> {
    return this.http.get<ShowroomConfigResponse>(this.productsApiUrl).pipe(
      switchMap((response) => from(this.mapFromShowroomResponse(response))),
      catchError(() => of(this.buildDefaultConfig())),
    );
  }

  fetchRenderPlan(
    layoutIntent: string,
    request: ShowroomRenderPlanRequest = {},
  ): Observable<ShowroomRenderPlanResponse> {
    const { maxHeroProducts = 4, layoutDensity, aisleSpacing } = request;

    return this.http
      .post<ShowroomRenderPlanResponse>(this.renderPlanApiUrl, {
        layoutIntent,
        maxHeroProducts,
        layoutDensity,
        aisleSpacing,
      })
      .pipe(tap((plan) => (this.currentRenderPlan = plan)));
  }

  getRenderPlanSnapshot(): ShowroomRenderPlanResponse | null {
    return this.currentRenderPlan;
  }

  async extractBrandColors(logoUrl: string): Promise<{ primary: string; palette: string[] }> {
    const image = await this.loadImage(logoUrl);
    const dominant = await getColor(image);
    const palette = await getPalette(image, { colorCount: 5 });
    const paletteHex = (palette ?? []).map((color) => color.hex());
    const primary = dominant?.hex() ?? paletteHex[0] ?? this.getPaletteColor(0);

    return {
      primary,
      palette: paletteHex,
    };
  }

  private async mapFromShowroomResponse(response: ShowroomConfigResponse): Promise<ShowroomConfig> {
    console.log('Raw showroom config response:', response);
    const fallback = this.buildDefaultConfig();
    const storeLogoUrl = response.store?.logoUrl?.trim() || undefined;
    const responsePalette = this.normalizePalette(response.aiInsights?.palette);
    const extractedPalette = await this.tryExtractPaletteFromLogo(storeLogoUrl);
    const palette =
      extractedPalette.length > 0
        ? extractedPalette
        : responsePalette.length > 0
          ? responsePalette
          : fallback.aiInsights.palette;

    console.log('Using color palette:', palette);
    const products = (response.products ?? []).slice(0, 80).map((product, index) => ({
      id: product.id?.trim() || `item-${index + 1}`,
      title: product.title?.trim() || `Product ${index + 1}`,
      url: product.url?.trim() || this.storefrontUrl,
      imageUrl: product.imageUrl,
      colorHex:
        extractedPalette.length > 0
          ? extractedPalette[index % extractedPalette.length]
          : product.colorHex || palette[index % palette.length] || this.getPaletteColor(index),
    }));

    const aiInsights: ShowroomAiInsights = {
      tagline: response.aiInsights?.tagline?.trim() || fallback.aiInsights.tagline,
      themeName: response.aiInsights?.themeName?.trim() || fallback.aiInsights.themeName,
      brandCopy: response.aiInsights?.brandCopy?.trim() || fallback.aiInsights.brandCopy,
      palette,
      featuredProductIds:
        response.aiInsights?.featuredProductIds?.filter(
          (id) => typeof id === 'string' && id.length > 0,
        ) || fallback.aiInsights.featuredProductIds,
    };

    return {
      store: {
        name: response.store?.name?.trim() || fallback.store.name,
        url: response.store?.url?.trim() || fallback.store.url,
        logoUrl: storeLogoUrl,
      },
      products,
      aiInsights,
    };
  }

  // Compatibility fallback for older /api/v1/shopify/products payloads.
  private mapFromShopifyResponse(response: ShopifyProductListResponse): ShowroomConfig {
    const fallback = this.buildDefaultConfig();
    const products = (response.products ?? [])
      .slice(0, 80)
      .map((product, index) => this.mapProduct(product, index));

    return {
      ...fallback,
      products,
    };
  }

  private mapProduct(product: ShopifySyncedProduct, index: number): ShowroomProduct {
    const title = product.title?.trim() || `Product ${index + 1}`;
    const handle = product.handle?.trim();

    return {
      id: String(product.id ?? `item-${index + 1}`),
      title,
      url: handle ? `${this.storefrontUrl}/products/${handle}` : this.storefrontUrl,
      imageUrl: product.images?.[0]?.src,
      colorHex: this.getPaletteColor(index),
    };
  }

  private buildDefaultConfig(): ShowroomConfig {
    return {
      store: {
        ...DEFAULT_SHOWROOM_CONFIG.store,
        name: this.getStoreNameFromUrl(this.storefrontUrl),
        url: this.storefrontUrl,
      },
      products: [],
      aiInsights: DEFAULT_SHOWROOM_CONFIG.aiInsights,
    };
  }

  private getStoreNameFromUrl(url: string): string {
    try {
      const hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
      const baseName = hostname.endsWith('.myshopify.com')
        ? hostname.replace('.myshopify.com', '')
        : hostname.split('.')[0];

      return baseName
        .split(/[-_]+/)
        .filter((part) => part.length > 0)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
    } catch {
      return DEFAULT_SHOWROOM_CONFIG.store.name;
    }
  }

  private getPaletteColor(index: number): string {
    const palette = ['#f5f0e8', '#fffaf1', '#f8f6f2', '#ece7dd', '#f2ede4'];
    return palette[index % palette.length];
  }

  private normalizePalette(palette: string[] | undefined): string[] {
    return (palette ?? []).filter((color) => /^#([0-9a-fA-F]{6})$/.test(color));
  }

  private async tryExtractPaletteFromLogo(logoUrl: string | undefined): Promise<string[]> {
    if (!logoUrl) {
      return [];
    }

    try {
      const extracted = await this.extractBrandColors(logoUrl);
      return this.normalizePalette(extracted.palette);
    } catch {
      return [];
    }
  }

  private loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to load image for color extraction.'));
      img.src = url;
    });
  }
}
