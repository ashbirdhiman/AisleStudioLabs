package com.example.springbackend.shopify;

import com.example.springbackend.shopify.dto.ShopifyProductsResponse;
import com.example.springbackend.shopify.dto.ShopifySyncRequest;
import com.example.springbackend.shopify.dto.SyncedProduct;
import com.example.springbackend.shopify.dto.SyncResponses;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

@Service
public class ShopifySyncService {

    private final ShopifyConfig config;
    private final RestClient restClient;
    private final List<SyncedProduct> cachedProducts = new ArrayList<>();
    private Instant lastSyncedAt;
    private String lastSyncedStoreUrl;

    public ShopifySyncService(ShopifyConfig config) {
        this.config = config;
        this.restClient = RestClient.builder().build();
    }

    public synchronized SyncResponses.SyncResult syncProducts() {
        return syncProducts(null);
    }

    public synchronized SyncResponses.SyncResult syncProducts(ShopifySyncRequest request) {
        EffectiveSyncConfig effectiveConfig = toEffectiveConfig(request);
        validateConfig(effectiveConfig);

        String url = buildProductsUrl(effectiveConfig);
        RestClient.RequestHeadersSpec<?> requestSpec = restClient.get()
            .uri(url)
            .accept(MediaType.APPLICATION_JSON);

        if (effectiveConfig.useAdminApi()) {
            requestSpec = requestSpec.header("X-Shopify-Access-Token", effectiveConfig.adminApiToken());
        }

        ShopifyProductsResponse response = requestSpec
            .retrieve()
            .body(ShopifyProductsResponse.class);

        if (response == null || response.products() == null) {
            cachedProducts.clear();
            lastSyncedAt = Instant.now();
            lastSyncedStoreUrl = effectiveConfig.storefrontUrl();
            return new SyncResponses.SyncResult(true, "No products returned by Shopify.", 0, lastSyncedAt);
        }

        List<SyncedProduct> synced = response.products().stream()
                .map(this::toSyncedProduct)
                .collect(Collectors.toList());

        cachedProducts.clear();
        cachedProducts.addAll(synced);
        lastSyncedAt = Instant.now();
        lastSyncedStoreUrl = effectiveConfig.storefrontUrl();

        String modeLabel = effectiveConfig.useAdminApi() ? "admin" : "public";
        return new SyncResponses.SyncResult(true, "Shopify product sync completed (" + modeLabel + " mode).", cachedProducts.size(), lastSyncedAt);
    }

    public synchronized SyncResponses.ProductListResponse getCachedProducts() {
        return new SyncResponses.ProductListResponse(
                cachedProducts.size(),
                lastSyncedAt,
                List.copyOf(cachedProducts)
        );
    }

    public synchronized String getLastSyncedStoreUrl() {
        return lastSyncedStoreUrl;
    }

    private SyncedProduct toSyncedProduct(ShopifyProductsResponse.ShopifyProductDto product) {
        List<SyncedProduct.Image> images = product.images() == null
                ? List.of()
                : product.images().stream()
                .map(image -> new SyncedProduct.Image(image.id(), image.src(), image.alt()))
                .toList();

        List<SyncedProduct.Variant> variants = product.variants() == null
                ? List.of()
                : product.variants().stream()
                .map(variant -> new SyncedProduct.Variant(
                        variant.id(),
                        variant.title(),
                        variant.price(),
                        variant.compareAtPrice(),
                        variant.sku(),
                        variant.inventoryQuantity(),
                        variant.inventoryPolicy()
                ))
                .toList();

        return new SyncedProduct(
                product.id(),
                product.title(),
                product.handle(),
                product.vendor(),
                product.productType(),
                product.status(),
                images,
                variants
        );
    }

    private String buildProductsUrl(EffectiveSyncConfig effectiveConfig) {
        if (effectiveConfig.useAdminApi()) {
            return "https://" + effectiveConfig.shopDomain() + "/admin/api/" + effectiveConfig.apiVersion() + "/products.json?limit=" + effectiveConfig.productSyncLimit();
        }
        return effectiveConfig.publicProductsUrl();
    }

    private void validateConfig(EffectiveSyncConfig effectiveConfig) {
        if (effectiveConfig.useAdminApi()) {
            if (!StringUtils.hasText(effectiveConfig.shopDomain())
                    || !StringUtils.hasText(effectiveConfig.adminApiToken())
                    || !StringUtils.hasText(effectiveConfig.apiVersion())) {
                throw new IllegalStateException("Missing Shopify admin config. Pass shopUrl, adminApiToken, apiVersion in request or set defaults in application properties.");
            }
            return;
        }

        if (!StringUtils.hasText(effectiveConfig.publicProductsUrl())) {
            throw new IllegalStateException("Missing shopUrl for public sync mode.");
        }
    }

    private EffectiveSyncConfig toEffectiveConfig(ShopifySyncRequest request) {
        String rawShopUrl = request != null && StringUtils.hasText(request.shopUrl())
                ? request.shopUrl().trim()
                : config.shopDomain();

        String adminApiToken = request != null && StringUtils.hasText(request.adminApiToken())
                ? request.adminApiToken().trim()
                : config.adminApiToken();

        String apiVersion = request != null && StringUtils.hasText(request.apiVersion())
                ? request.apiVersion().trim()
                : config.apiVersion();

        int limit = request != null && request.productSyncLimit() != null
                ? request.productSyncLimit()
                : (config.productSyncLimit() == null ? 50 : config.productSyncLimit());

        int safeLimit = Math.max(1, Math.min(250, limit));
        boolean useAdminApi = StringUtils.hasText(adminApiToken);

        return new EffectiveSyncConfig(
                normalizeShopDomain(rawShopUrl),
                adminApiToken,
                apiVersion,
                safeLimit,
                normalizeProductsJsonUrl(rawShopUrl, safeLimit),
                normalizeStorefrontUrl(rawShopUrl),
                useAdminApi
        );
    }

    private String normalizeStorefrontUrl(String rawValue) {
        String domain = normalizeShopDomain(rawValue);
        if (!StringUtils.hasText(domain)) {
            return null;
        }
        return "https://" + domain;
    }

    private String normalizeProductsJsonUrl(String rawValue, int limit) {
        if (!StringUtils.hasText(rawValue)) {
            return null;
        }

        String normalized = rawValue.trim();
        if (!(normalized.startsWith("https://") || normalized.startsWith("http://"))) {
            normalized = "https://" + normalized;
        }

        int queryIndex = normalized.indexOf('?');
        String withoutQuery = queryIndex >= 0 ? normalized.substring(0, queryIndex) : normalized;

        if (!withoutQuery.contains("/products.json")) {
            if (withoutQuery.endsWith("/")) {
                withoutQuery = withoutQuery + "products.json";
            } else {
                withoutQuery = withoutQuery + "/products.json";
            }
        }

        return withoutQuery + "?limit=" + limit;
    }

    private String normalizeShopDomain(String rawValue) {
        if (!StringUtils.hasText(rawValue)) {
            return rawValue;
        }

        String normalized = rawValue.trim().toLowerCase(Locale.ROOT);
        normalized = normalized.replace("https://", "");
        normalized = normalized.replace("http://", "");
        int slashIndex = normalized.indexOf('/');
        if (slashIndex >= 0) {
            normalized = normalized.substring(0, slashIndex);
        }
        return normalized;
    }

    private record EffectiveSyncConfig(
            String shopDomain,
            String adminApiToken,
            String apiVersion,
            int productSyncLimit,
            String publicProductsUrl,
            String storefrontUrl,
            boolean useAdminApi
    ) {
    }
}
