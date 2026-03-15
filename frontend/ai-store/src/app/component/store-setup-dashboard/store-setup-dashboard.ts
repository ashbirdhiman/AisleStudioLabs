import { CommonModule } from '@angular/common';
import { Component, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { AiStoreScene } from '../ai-store-scene/ai-store-scene';
import { ShowroomConfigService } from '../../services/showroom-config.service';

interface PipelineStep {
  id: number;
  key: 'connect' | 'layout' | 'render';
  title: string;
  subtitle: string;
}

interface ProductPreview {
  id: string;
  title: string;
  category: string;
  price: number;
}

interface BrandAssetState {
  logoUrl: string;
  palette: string[];
  headingFont: string;
  bodyFont: string;
  confidence: number;
}

interface LayoutOption {
  id: string;
  title: string;
  description: string;
  density: 'Low' | 'Medium' | 'High';
  merchandisingScore: number;
}

interface ShopifySyncResponse {
  success: boolean;
  message: string;
  syncedCount: number;
  syncedAt: string | null;
}

interface ShopifyProductImage {
  src?: string;
}

interface ShopifyProductVariant {
  price?: string;
}

interface ShopifyProductItem {
  id: number;
  title?: string;
  productType?: string;
  images?: ShopifyProductImage[];
  variants?: ShopifyProductVariant[];
}

interface ShopifyProductsResponse {
  count: number;
  lastSyncedAt: string | null;
  products: ShopifyProductItem[];
}

interface LayoutRationaleDecision {
  title: string;
  reason: string;
  metricLabel: string;
  metricValue: string;
  confidence: number;
}

interface LayoutRationaleResponse {
  layoutIntent: string;
  summary: string;
  productCount: number;
  decisions: LayoutRationaleDecision[];
  generatedAt: string;
}

@Component({
  selector: 'app-store-setup-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, AiStoreScene],
  templateUrl: './store-setup-dashboard.html',
  styleUrl: './store-setup-dashboard.scss',
})
export class StoreSetupDashboard implements OnDestroy {
  private readonly http: HttpClient;
  private readonly showroomConfigService: ShowroomConfigService;
  private readonly shopifySyncApiUrl = 'http://localhost:8080/api/v1/shopify/sync';
  private readonly shopifyProductsApiUrl = 'http://localhost:8080/api/v1/shopify/products';
  private readonly layoutRationaleApiUrl = 'http://localhost:8080/api/v1/showroom/layout-rationale';

  constructor(http: HttpClient, showroomConfigService: ShowroomConfigService) {
    this.http = http;
    this.showroomConfigService = showroomConfigService;
  }

  readonly steps: PipelineStep[] = [
    {
      id: 1,
      key: 'connect',
      title: 'Connect Store',
      subtitle: 'Verify Shopify URL',
    },
    {
      id: 2,
      key: 'layout',
      title: 'AI Layout Generator',
      subtitle: 'Background data ready check',
    },
    {
      id: 3,
      key: 'render',
      title: '3D Rendering',
      subtitle: 'Preview immersive showroom',
    },
  ];

  currentStep = 1;

  shopUrl = '';
  productSyncLimit = 40;
  storeName = '';
  connectStatus: 'idle' | 'loading' | 'success' | 'error' = 'idle';
  connectMessage = 'Enter your shop URL to begin.';
  lastSyncedCount: number | null = null;

  productsStatus: 'idle' | 'loading' | 'success' | 'error' = 'idle';
  productCount = 0;
  categories: string[] = [];
  selectedCategories: string[] = [];
  productPreview: ProductPreview[] = [];

  brandStatus: 'idle' | 'loading' | 'success' | 'error' = 'idle';
  brandAssets: BrandAssetState = {
    logoUrl: '',
    palette: ['#d6c4a0', '#f8f4eb', '#2b3a42', '#0d1b2a'],
    headingFont: 'Space Grotesk',
    bodyFont: 'Manrope',
    confidence: 0,
  };

  layoutStatus: 'idle' | 'loading' | 'success' | 'error' = 'idle';
  layoutIntent: 'Premium Minimal' | 'High Conversion' | 'Story-led Showcase' = 'Premium Minimal';
  layoutDensity = 55;
  aisleSpacing = 40;
  layoutOptions: LayoutOption[] = [];
  selectedLayoutId = '';
  rationaleStatus: 'idle' | 'loading' | 'success' | 'error' = 'idle';
  rationaleSummary = '';
  rationaleDecisions: LayoutRationaleDecision[] = [];
  rationaleErrorMessage = '';

  renderStatus: 'idle' | 'loading' | 'success' | 'error' = 'idle';
  renderPhase = 'Waiting to start rendering.';
  renderProgress = 0;

  private renderTimer: ReturnType<typeof setInterval> | null = null;

  ngOnDestroy(): void {
    if (this.renderTimer) {
      clearInterval(this.renderTimer);
      this.renderTimer = null;
    }
  }

  isStepComplete(stepId: number): boolean {
    if (stepId === 1) {
      return this.connectStatus === 'success';
    }

    if (stepId === 2) {
      return this.layoutStatus === 'success' && !!this.selectedLayoutId;
    }

    if (stepId === 3) {
      return this.renderStatus === 'success';
    }

    return false;
  }

  canOpenStep(stepId: number): boolean {
    if (stepId <= this.currentStep) {
      return true;
    }

    for (let index = 1; index < stepId; index += 1) {
      if (!this.isStepComplete(index)) {
        return false;
      }
    }

    return true;
  }

  goToStep(stepId: number): void {
    if (this.canOpenStep(stepId)) {
      this.currentStep = stepId;
    }
  }

  connectStore(): void {
    const normalizedUrl = this.normalizeShopUrl(this.shopUrl);
    const isValid = this.isValidHttpUrl(normalizedUrl);
    const safeSyncLimit = Math.max(1, Math.min(250, Number(this.productSyncLimit) || 40));

    if (!isValid) {
      this.connectStatus = 'error';
      this.connectMessage = 'Use a valid URL (example: https://cocolab.com).';
      return;
    }

    this.connectStatus = 'loading';
    this.connectMessage = 'Syncing products from Shopify...';

    this.http
      .post<ShopifySyncResponse>(this.shopifySyncApiUrl, {
        shopUrl: normalizedUrl,
        productSyncLimit: safeSyncLimit,
      })
      .subscribe({
        next: (response) => {
          if (!response.success) {
            this.connectStatus = 'error';
            this.connectMessage = response.message || 'Shopify sync failed.';
            return;
          }

          this.connectStatus = 'success';
          this.lastSyncedCount = response.syncedCount;
          this.storeName = this.formatStoreName(normalizedUrl);
          this.connectMessage = `Connected to ${this.storeName}. Synced ${response.syncedCount} products.`;
          this.startBackgroundPreparation();
          this.autoAdvanceToNextStep();
        },
        error: (error) => {
          this.connectStatus = 'error';
          const message = error?.error?.message || 'Could not reach /api/v1/shopify/sync';
          this.connectMessage = message;
        },
      });
  }

  fetchProducts(): void {
    if (this.connectStatus !== 'success') {
      return;
    }

    this.productsStatus = 'loading';

    this.http.get<ShopifyProductsResponse>(this.shopifyProductsApiUrl).subscribe({
      next: (response) => {
        const products = response.products ?? [];
        const categories = Array.from(
          new Set(
            products
              .map((product) => product.productType?.trim())
              .filter((productType): productType is string => !!productType),
          ),
        );

        this.productCount = response.count ?? products.length;
        this.categories = categories;
        this.selectedCategories = [...categories];
        this.productPreview = products.slice(0, 8).map((product) => ({
          id: String(product.id),
          title: product.title?.trim() || 'Untitled Product',
          category: product.productType?.trim() || 'General',
          price: this.getProductPrice(product),
        }));

        this.productsStatus = 'success';
      },
      error: () => {
        this.productsStatus = 'error';
      },
    });
  }

  toggleCategory(category: string): void {
    if (this.selectedCategories.includes(category)) {
      this.selectedCategories = this.selectedCategories.filter((item) => item !== category);
      return;
    }

    this.selectedCategories = [...this.selectedCategories, category];
  }

  fetchBrandAssets(): void {
    if (this.connectStatus !== 'success') {
      return;
    }

    this.brandStatus = 'loading';

    setTimeout(() => {
      const storeSlug = this.extractStoreSlug(this.shopUrl);

      this.brandAssets = {
        logoUrl: `https://dummyimage.com/320x120/101820/ffffff&text=${encodeURIComponent(storeSlug || 'brand')}`,
        palette: ['#d4b996', '#f2e9dd', '#13293d', '#3e5c76'],
        headingFont: 'Sora',
        bodyFont: 'Manrope',
        confidence: 93,
      };
      this.brandStatus = 'success';
    }, 1300);
  }

  generateLayouts(): void {
    if (this.productsStatus !== 'success') {
      this.layoutStatus = 'error';
      return;
    }

    this.layoutStatus = 'loading';
    this.rationaleStatus = 'loading';
    this.rationaleSummary = '';
    this.rationaleDecisions = [];
    this.rationaleErrorMessage = '';

    this.fetchLayoutRationale();
    this.fetchRenderPlan();

    setTimeout(() => {
      const galleryDensity = this.mapToDensityBand(this.layoutDensity);
      const storyDensity = this.mapToDensityBand(
        Math.round((this.layoutDensity + (100 - this.aisleSpacing)) / 2),
      );
      const conversionDensity = this.mapToDensityBand(
        this.layoutDensity + Math.round((50 - this.aisleSpacing) / 2),
      );
      const galleryScore = this.clampMerchScore(
        80 + Math.round((this.aisleSpacing - 50) * 0.2 + (50 - this.layoutDensity) * 0.25),
      );
      const storyScore = this.clampMerchScore(
        88 +
          Math.round(
            (10 - Math.abs(this.layoutDensity - 55)) * 0.25 + (this.aisleSpacing - 45) * 0.1,
          ),
      );
      const conversionScore = this.clampMerchScore(
        84 + Math.round((this.layoutDensity - 50) * 0.22 + (50 - this.aisleSpacing) * 0.18),
      );

      this.layoutOptions = [
        {
          id: 'L1',
          title: `${this.layoutIntent} - Gallery Spine`,
          description: `Central boulevard with premium hero islands and aisle spacing tuned to ${this.aisleSpacing}.`,
          density: galleryDensity,
          merchandisingScore: galleryScore,
        },
        {
          id: 'L2',
          title: `${this.layoutIntent} - Story Loop`,
          description: `Curated loop balancing discovery moments with spacing around ${this.aisleSpacing}.`,
          density: storyDensity,
          merchandisingScore: storyScore,
        },
        {
          id: 'L3',
          title: `${this.layoutIntent} - Conversion Grid`,
          description: `High-visibility grid calibrated for product density ${this.layoutDensity}.`,
          density: conversionDensity,
          merchandisingScore: conversionScore,
        },
      ];

      this.selectedLayoutId = this.layoutOptions[1].id;
      this.layoutStatus = 'success';
      this.autoAdvanceToNextStep();
    }, 1400);
  }

  selectLayout(layoutId: string): void {
    this.selectedLayoutId = layoutId;
    this.autoAdvanceToNextStep();
  }

  startRender(): void {
    if (!this.selectedLayoutId) {
      return;
    }

    this.renderStatus = 'loading';
    this.renderProgress = 0;
    this.renderPhase = 'Creating showroom shell...';

    if (this.renderTimer) {
      clearInterval(this.renderTimer);
      this.renderTimer = null;
    }

    this.renderTimer = setInterval(() => {
      this.renderProgress += 9;

      if (this.renderProgress >= 25 && this.renderProgress < 50) {
        this.renderPhase = 'Placing fixtures and navigational pathways...';
      } else if (this.renderProgress >= 50 && this.renderProgress < 75) {
        this.renderPhase = 'Mapping products to shelves and hero zones...';
      } else if (this.renderProgress >= 75 && this.renderProgress < 100) {
        this.renderPhase = 'Applying branded light and material polish...';
      }

      if (this.renderProgress >= 100) {
        this.renderProgress = 100;
        this.renderPhase = 'Render complete. Enter your interactive store preview.';
        this.renderStatus = 'success';
        this.autoAdvanceToNextStep();

        if (this.renderTimer) {
          clearInterval(this.renderTimer);
          this.renderTimer = null;
        }
      }
    }, 350);
  }

  get selectedLayout(): LayoutOption | null {
    return this.layoutOptions.find((layout) => layout.id === this.selectedLayoutId) ?? null;
  }

  private startBackgroundPreparation(): void {
    this.fetchProducts();
    this.fetchBrandAssets();
  }

  private fetchLayoutRationale(): void {
    this.http
      .post<LayoutRationaleResponse>(this.layoutRationaleApiUrl, {
        layoutIntent: this.layoutIntent,
        maxDecisions: 5,
      })
      .subscribe({
        next: (response) => {
          this.rationaleStatus = 'success';
          this.rationaleSummary = response.summary || 'Generated explainable placement rationale.';
          this.rationaleDecisions = response.decisions ?? [];
        },
        error: () => {
          this.rationaleStatus = 'error';
          this.rationaleErrorMessage =
            'Could not load AI reasoning from /api/v1/showroom/layout-rationale.';
        },
      });
  }

  private fetchRenderPlan(): void {
    this.showroomConfigService
      .fetchRenderPlan(this.layoutIntent, {
        maxHeroProducts: 4,
        layoutDensity: this.layoutDensity,
        aisleSpacing: this.aisleSpacing,
      })
      .subscribe({
        error: () => {
          // Keep rendering fallback layout when render plan cannot be generated.
        },
      });
  }

  private mapToDensityBand(value: number): 'Low' | 'Medium' | 'High' {
    if (value >= 66) {
      return 'High';
    }

    if (value <= 39) {
      return 'Low';
    }

    return 'Medium';
  }

  private clampMerchScore(score: number): number {
    return Math.max(70, Math.min(98, score));
  }

  private autoAdvanceToNextStep(): void {
    if (this.currentStep >= this.steps.length) {
      return;
    }

    if (!this.isStepComplete(this.currentStep)) {
      return;
    }

    const nextStep = this.currentStep + 1;
    if (this.canOpenStep(nextStep)) {
      this.currentStep = nextStep;
    }
  }

  private formatStoreName(url: string): string {
    const hostname = this.extractStoreSlug(url);
    return hostname
      .split('-')
      .filter((part) => part.length > 0)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  private normalizeShopUrl(rawValue: string): string {
    return rawValue
      .trim()
      .toLowerCase()
      .replace('https://', '')
      .replace('http://', '')
      .replace(/\/.*/, '')
      .replace(/^/, 'https://');
  }

  private isValidHttpUrl(value: string): boolean {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  private extractStoreSlug(url: string): string {
    try {
      return new URL(this.normalizeShopUrl(url)).hostname.split('.')[0] || 'brand';
    } catch {
      return 'brand';
    }
  }

  private getProductPrice(product: ShopifyProductItem): number {
    const rawPrice = product.variants?.[0]?.price;
    const parsed = Number.parseFloat(rawPrice ?? '0');
    return Number.isFinite(parsed) ? parsed : 0;
  }
}
