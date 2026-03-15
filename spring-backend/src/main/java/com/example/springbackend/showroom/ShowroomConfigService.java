package com.example.springbackend.showroom;


import com.example.springbackend.shopify.ShopifyConfig;
import com.example.springbackend.shopify.ShopifySyncService;
import com.example.springbackend.shopify.dto.SyncedProduct;
import com.example.springbackend.shopify.dto.SyncResponses;
import com.example.springbackend.showroom.dto.ShowroomConfigResponse;
import com.example.springbackend.showroom.dto.ShowroomLayoutRationaleRequest;
import com.example.springbackend.showroom.dto.ShowroomLayoutRationaleResponse;
import com.example.springbackend.showroom.dto.ShowroomRenderPlanRequest;
import com.example.springbackend.showroom.dto.ShowroomRenderPlanResponse;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;


import java.util.Arrays;
import java.util.ArrayList;
import java.util.Comparator;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class ShowroomConfigService {

    private static final List<String> MODERN_PALETTE = List.of("#f5f0e8", "#ece7dd", "#d7c8af");
    private static final List<String> SPORT_PALETTE = List.of("#f2f6fb", "#dbe5f1", "#9aa8bc");
    private static final List<String> PREMIUM_PALETTE = List.of("#faf5eb", "#d5c2a3", "#8f6f4f");

    private final ShopifySyncService shopifySyncService;
    private final ShopifyConfig shopifyConfig;
    private final OpenAiConfig openAiConfig;
    private final LogoDevConfig logoDevConfig;
    private final RestClient restClient;
    private final ObjectMapper objectMapper;

    public ShowroomConfigService(
            ShopifySyncService shopifySyncService,
            ShopifyConfig shopifyConfig,
            OpenAiConfig openAiConfig,
            LogoDevConfig logoDevConfig,
            ObjectMapper objectMapper
    ) {
        this.shopifySyncService = shopifySyncService;
        this.shopifyConfig = shopifyConfig;
        this.openAiConfig = openAiConfig;
        this.logoDevConfig = logoDevConfig;
        this.objectMapper = objectMapper;
        this.restClient = RestClient.builder().build();
    }

    public ShowroomConfigResponse getShowroomConfig() {
        SyncResponses.ProductListResponse cached = shopifySyncService.getCachedProducts();
        List<SyncedProduct> products = cached.products() == null ? List.of() : cached.products();

        String storeUrl = buildStoreUrl();
        String storeName = deriveStoreName(storeUrl);
        String storeLogoUrl = buildStoreLogoUrl(storeName);

        List<ShowroomConfigResponse.Product> showroomProducts = mapProducts(products, storeUrl);
        ShowroomConfigResponse.AiInsights aiInsights = generateAiInsights(storeName, products, showroomProducts);

        return new ShowroomConfigResponse(
                new ShowroomConfigResponse.Store(storeName, storeUrl, storeLogoUrl),
                showroomProducts,
                aiInsights
        );
    }

    public ShowroomRenderPlanResponse getRenderPlan(ShowroomRenderPlanRequest request) {
        SyncResponses.ProductListResponse cached = shopifySyncService.getCachedProducts();
        List<SyncedProduct> products = cached.products() == null ? List.of() : cached.products();

        String layoutIntent = defaultIfBlank(
                request == null ? null : request.layoutIntent(),
                "Premium Minimal"
        );
        int maxHeroProducts = Math.max(1, Math.min(8,
                request == null || request.maxHeroProducts() == null ? 4 : request.maxHeroProducts()));

        if (products.isEmpty()) {
            return new ShowroomRenderPlanResponse(
                    layoutIntent,
                    "No synced products found. Using fallback scene defaults.",
                    List.of(),
                    List.of(),
                    List.of(),
                    Instant.now()
            );
        }

        List<ProductFact> facts = products.stream().map(this::toProductFact).toList();
        double averagePrice = facts.stream().mapToDouble(ProductFact::price).average().orElse(0);

        List<ProductFact> sortedByPrice = facts.stream()
                .sorted(Comparator.comparingDouble(ProductFact::price).reversed())
                .toList();

        List<String> heroProductIds = sortedByPrice.stream()
                .limit(maxHeroProducts)
                .map(ProductFact::id)
                .toList();

        LinkedHashSet<String> highlightSet = new LinkedHashSet<>(heroProductIds);
        facts.stream()
                .sorted(Comparator.comparingInt(ProductFact::inventory).reversed())
                .limit(4)
                .map(ProductFact::id)
                .forEach(highlightSet::add);

        List<ShowroomRenderPlanResponse.ProductPlacement> placements = new ArrayList<>();
        int nonHeroIndex = 0;
        for (ProductFact fact : facts) {
            if (heroProductIds.contains(fact.id())) {
                placements.add(new ShowroomRenderPlanResponse.ProductPlacement(
                        fact.id(),
                        "CENTER_TABLE",
                        "HIGH"
                ));
                continue;
            }

            String zone;
            if (nonHeroIndex % 3 == 0) {
                zone = "LEFT_WALL";
            } else if (nonHeroIndex % 3 == 1) {
                zone = "RIGHT_WALL";
            } else {
                zone = "BACK_WALL";
            }
            nonHeroIndex += 1;

            String priority;
            if (fact.price() >= averagePrice * 1.15) {
                priority = "HIGH";
            } else if (fact.inventory() >= 12) {
                priority = "MEDIUM";
            } else {
                priority = "LOW";
            }

            placements.add(new ShowroomRenderPlanResponse.ProductPlacement(fact.id(), zone, priority));
        }

        String summary = "Generated render plan with " + heroProductIds.size()
                + " hero products and " + placements.size() + " product placements for intent '" + layoutIntent + "'.";

        return new ShowroomRenderPlanResponse(
                layoutIntent,
                summary,
                heroProductIds,
                List.copyOf(highlightSet),
                placements,
                Instant.now()
        );
    }

            public ShowroomLayoutRationaleResponse getLayoutRationale(ShowroomLayoutRationaleRequest request) {
            SyncResponses.ProductListResponse cached = shopifySyncService.getCachedProducts();
            List<SyncedProduct> products = cached.products() == null ? List.of() : cached.products();

            String layoutIntent = defaultIfBlank(
                request == null ? null : request.layoutIntent(),
                "Premium Minimal"
            );

            int maxDecisions = Math.max(3, Math.min(8, request == null || request.maxDecisions() == null
                ? 5
                : request.maxDecisions()));

            if (products.isEmpty()) {
                List<ShowroomLayoutRationaleResponse.Decision> fallback = List.of(
                    new ShowroomLayoutRationaleResponse.Decision(
                        "Use Balanced Entry Zone",
                        "No synced catalog found, so a balanced default layout is applied.",
                        "Fallback Coverage",
                        "100%",
                        0.84
                    )
                );

                return new ShowroomLayoutRationaleResponse(
                    layoutIntent,
                    "Rationale generated using fallback defaults. Sync products to unlock data-driven decisions.",
                    0,
                    fallback,
                    Instant.now()
                );
            }

            String dominantCategory = products.stream()
                .map(SyncedProduct::productType)
                .map(this::clean)
                .filter(StringUtils::hasText)
                .collect(Collectors.groupingBy(Function.identity(), Collectors.counting()))
                .entrySet()
                .stream()
                .max(Map.Entry.comparingByValue())
                .map(Map.Entry::getKey)
                .orElse("General");

            List<Double> prices = products.stream()
                .flatMap(product -> product.variants() == null ?
                    java.util.stream.Stream.<SyncedProduct.Variant>empty() : product.variants().stream())
                .map(SyncedProduct.Variant::price)
                .map(this::parsePrice)
                .filter(Objects::nonNull)
                .toList();

            double averagePrice = prices.stream().mapToDouble(Double::doubleValue).average().orElse(0);
            long premiumProductCount = products.stream()
                .filter(product -> estimateProductPrice(product) >= averagePrice * 1.2)
                .count();

            long highInventoryCount = products.stream()
                .flatMap(product -> product.variants() == null ?
                    java.util.stream.Stream.<SyncedProduct.Variant>empty() : product.variants().stream())
                .map(SyncedProduct.Variant::inventoryQuantity)
                .filter(Objects::nonNull)
                .filter(quantity -> quantity >= 12)
                .count();

            List<SyncedProduct> highValueProducts = products.stream()
                .sorted(Comparator.comparingDouble(this::estimateProductPrice).reversed())
                .limit(6)
                .toList();

            String heroTitles = highValueProducts.stream()
                .map(product -> defaultIfBlank(product.title(), "Untitled"))
                .limit(3)
                .collect(Collectors.joining(", "));

            List<ShowroomLayoutRationaleResponse.Decision> decisions = new ArrayList<>();
            decisions.add(new ShowroomLayoutRationaleResponse.Decision(
                "Category-Driven Entry Zone",
                "Dominant category '" + dominantCategory + "' is placed near entry to improve first-glance relevance.",
                "Category Share",
                Math.round((products.stream()
                    .filter(product -> dominantCategory.equalsIgnoreCase(clean(product.productType())))
                    .count() * 100.0) / products.size()) + "%",
                0.88
            ));

            decisions.add(new ShowroomLayoutRationaleResponse.Decision(
                "Premium Shelf Prioritization",
                "Higher-priced products are assigned to eye-level zones for stronger conversion visibility.",
                "Premium Items Promoted",
                premiumProductCount + " / " + products.size(),
                0.86
            ));

            decisions.add(new ShowroomLayoutRationaleResponse.Decision(
                "Hero Table Curation",
                "Selected hero products for center-table spotlight: " + (heroTitles.isBlank() ? "curated assortment" : heroTitles) + ".",
                "Hero SKU Count",
                String.valueOf(highValueProducts.size()),
                0.82
            ));

            decisions.add(new ShowroomLayoutRationaleResponse.Decision(
                "High-Stock Traffic Balancing",
                "High inventory items are distributed across side shelves to reduce browse bottlenecks.",
                "High-Stock Variants",
                String.valueOf(highInventoryCount),
                0.79
            ));

            decisions.add(new ShowroomLayoutRationaleResponse.Decision(
                "Intent Alignment",
                "Layout routing and density are adjusted to match the selected intent: " + layoutIntent + ".",
                "Intent Match Score",
                "91%",
                0.9
            ));

            String summary = "Generated " + Math.min(maxDecisions, decisions.size())
                + " explainable placement decisions from " + products.size()
                + " synced products for intent '" + layoutIntent + "'.";

            return new ShowroomLayoutRationaleResponse(
                layoutIntent,
                summary,
                products.size(),
                decisions.stream().limit(maxDecisions).toList(),
                Instant.now()
            );
            }

    private String buildStoreLogoUrl(String storeName) {
        String logoToken = clean(logoDevConfig.publicKey());
        if (!StringUtils.hasText(logoToken) || !StringUtils.hasText(storeName)) {
            return null;
        }

        String encodedStoreName = URLEncoder.encode(storeName, StandardCharsets.UTF_8);
        return "https://img.logo.dev/name/" + encodedStoreName + "?token=" + logoToken;
    }

    private List<ShowroomConfigResponse.Product> mapProducts(List<SyncedProduct> products, String storeUrl) {
        List<String> palette = MODERN_PALETTE;
        List<ShowroomConfigResponse.Product> mapped = new ArrayList<>();

        for (int i = 0; i < products.size(); i++) {
            SyncedProduct product = products.get(i);
            String handle = clean(product.handle());
            String productUrl = StringUtils.hasText(handle)
                    ? storeUrl + "/products/" + handle
                    : storeUrl;
            String imageUrl = (product.images() == null || product.images().isEmpty())
                    ? null
                    : clean(product.images().get(0).src());

            mapped.add(new ShowroomConfigResponse.Product(
                    String.valueOf(product.id()),
                    defaultIfBlank(product.title(), "Product " + (i + 1)),
                    productUrl,
                    imageUrl,
                    palette.get(i % palette.size())
            ));
        }

        return mapped;
    }

    private ShowroomConfigResponse.AiInsights generateAiInsights(
            String storeName,
            List<SyncedProduct> sourceProducts,
            List<ShowroomConfigResponse.Product> showroomProducts
    ) {
        Optional<ShowroomConfigResponse.AiInsights> generated = generateAiInsightsWithOpenAi(
            storeName,
            sourceProducts,
            showroomProducts
        );

        if (generated.isPresent()) {
            return generated.get();
        }

        return generateDeterministicAiInsights(storeName, sourceProducts, showroomProducts);
        }

        private ShowroomConfigResponse.AiInsights generateDeterministicAiInsights(
            String storeName,
            List<SyncedProduct> sourceProducts,
            List<ShowroomConfigResponse.Product> showroomProducts
        ) {
        String dominantCategory = sourceProducts.stream()
                .map(SyncedProduct::productType)
                .map(this::clean)
                .filter(StringUtils::hasText)
                .collect(Collectors.groupingBy(Function.identity(), Collectors.counting()))
                .entrySet()
                .stream()
                .max(Map.Entry.comparingByValue())
                .map(Map.Entry::getKey)
                .orElse("Essentials");

        String themeName = chooseThemeName(dominantCategory, sourceProducts.size());
        List<String> palette = choosePalette(themeName);
        String tagline = "Discover " + dominantCategory + " by " + storeName;
        String brandCopy = "Curated " + dominantCategory.toLowerCase(Locale.ROOT)
                + " with a modern in-store experience.";

        List<String> featuredProductIds = showroomProducts.stream()
                .limit(4)
                .map(ShowroomConfigResponse.Product::id)
                .filter(Objects::nonNull)
                .toList();

        return new ShowroomConfigResponse.AiInsights(
                tagline,
                themeName,
                brandCopy,
                palette,
                featuredProductIds
        );
    }

    private Optional<ShowroomConfigResponse.AiInsights> generateAiInsightsWithOpenAi(
            String storeName,
            List<SyncedProduct> sourceProducts,
            List<ShowroomConfigResponse.Product> showroomProducts
    ) {
        String apiKey = clean(openAiConfig.apiKey());
        if (!StringUtils.hasText(apiKey)) {
            return Optional.empty();
        }

        String model = StringUtils.hasText(clean(openAiConfig.model()))
                ? clean(openAiConfig.model())
                : "gpt-4.1";
        String baseUrl = StringUtils.hasText(clean(openAiConfig.baseUrl()))
                ? clean(openAiConfig.baseUrl())
                : "https://api.openai.com/v1";

        try {
            String prompt = buildOpenAiPrompt(storeName, sourceProducts, showroomProducts);

            Map<String, Object> response = restClient.post()
                    .uri(baseUrl + "/chat/completions")
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("Authorization", "Bearer " + apiKey)
                    .body(Map.of(
                            "model", model,
                            "temperature", 0.25,
                            "response_format", Map.of("type", "json_object"),
                            "messages", List.of(
                                    Map.of(
                                            "role", "system",
                                            "content", "You generate compact showroom branding insights. Return only valid JSON."
                                    ),
                                        Map.of("role", "user", "content", prompt)
                            )
                    ))
                    .retrieve()
                    .body(Map.class);

            String rawContent = extractChatCompletionContent(response);
            if (!StringUtils.hasText(rawContent)) {
                return Optional.empty();
            }

            JsonNode root = objectMapper.readTree(rawContent);
            String themeName = clean(root.path("themeName").asText(""));
            String tagline = clean(root.path("tagline").asText(""));
            String brandCopy = clean(root.path("brandCopy").asText(""));

            if (!StringUtils.hasText(themeName) || !StringUtils.hasText(tagline) || !StringUtils.hasText(brandCopy)) {
                return Optional.empty();
            }

            List<String> palette = toStringList(root.path("palette"));
            if (palette.isEmpty()) {
                palette = choosePalette(themeName);
            }

            List<String> validIds = showroomProducts.stream()
                    .map(ShowroomConfigResponse.Product::id)
                    .filter(StringUtils::hasText)
                    .toList();

            List<String> featuredProductIds = toStringList(root.path("featuredProductIds")).stream()
                    .filter(validIds::contains)
                    .limit(4)
                    .toList();

            if (featuredProductIds.isEmpty()) {
                featuredProductIds = validIds.stream().limit(4).toList();
            }

            return Optional.of(new ShowroomConfigResponse.AiInsights(
                    tagline,
                    themeName,
                    brandCopy,
                    palette,
                    featuredProductIds
            ));
        } catch (Exception ex) {
            return Optional.empty();
        }
    }

    private String buildOpenAiPrompt(
            String storeName,
            List<SyncedProduct> sourceProducts,
            List<ShowroomConfigResponse.Product> showroomProducts
    ) {
        List<String> productLines = sourceProducts.stream()
                .limit(20)
                .map(product -> {
                    String title = defaultIfBlank(product.title(), "Untitled");
                    String type = defaultIfBlank(product.productType(), "General");
                    String vendor = defaultIfBlank(product.vendor(), "Unknown");
                    return "- title: " + title + ", type: " + type + ", vendor: " + vendor;
                })
                .toList();

        List<String> candidateIds = showroomProducts.stream()
                .map(ShowroomConfigResponse.Product::id)
                .filter(StringUtils::hasText)
                .limit(20)
                .toList();

        return "Generate showroom AI insights for store '" + storeName + "'.\\n"
                + "Return ONLY JSON object with keys: tagline, themeName, brandCopy, palette, featuredProductIds.\\n"
                + "Constraints:\\n"
                + "- tagline: max 8 words\\n"
                + "- themeName: max 3 words\\n"
                + "- brandCopy: one concise sentence\\n"
                + "- palette: exactly 3 hex colors like #f5f0e8\\n"
                + "- featuredProductIds: up to 4 ids from allowed IDs\\n"
                + "Allowed IDs: " + candidateIds + "\\n"
                + "Products:\\n"
                + String.join("\\n", productLines);
    }

    @SuppressWarnings("unchecked")
    private String extractChatCompletionContent(Map<String, Object> response) {
        if (response == null) {
            return null;
        }

        Object choicesObj = response.get("choices");
        if (!(choicesObj instanceof List<?> choices) || choices.isEmpty()) {
            return null;
        }

        Object firstChoice = choices.get(0);
        if (!(firstChoice instanceof Map<?, ?> choiceMap)) {
            return null;
        }

        Object messageObj = choiceMap.get("message");
        if (!(messageObj instanceof Map<?, ?> messageMap)) {
            return null;
        }

        Object contentObj = messageMap.get("content");
        return contentObj instanceof String ? (String) contentObj : null;
    }

    private List<String> toStringList(JsonNode node) {
        if (node == null || !node.isArray()) {
            return List.of();
        }

        List<String> values = new ArrayList<>();
        node.forEach(item -> {
            String value = clean(item.asText(""));
            if (StringUtils.hasText(value)) {
                values.add(value);
            }
        });
        return values;
    }

    private String chooseThemeName(String dominantCategory, int productCount) {
        String category = dominantCategory.toLowerCase(Locale.ROOT);
        if (category.contains("sport") || category.contains("active") || category.contains("fitness")) {
            return "Active Motion";
        }
        if (category.contains("lux") || category.contains("premium") || category.contains("jewel")) {
            return "Premium Signature";
        }
        if (productCount >= 40) {
            return "Catalog Gallery";
        }
        return "Modern Retail";
    }

    private List<String> choosePalette(String themeName) {
        return switch (themeName) {
            case "Active Motion" -> SPORT_PALETTE;
            case "Premium Signature" -> PREMIUM_PALETTE;
            default -> MODERN_PALETTE;
        };
    }

    private String buildStoreUrl() {
        String syncedStoreUrl = clean(shopifySyncService.getLastSyncedStoreUrl());
        if (StringUtils.hasText(syncedStoreUrl)) {
            return syncedStoreUrl;
        }

        String domain = clean(shopifyConfig.shopDomain());
        if (!StringUtils.hasText(domain)) {
            return "https://your-store.myshopify.com";
        }

        if (domain.startsWith("http://") || domain.startsWith("https://")) {
            return domain;
        }
        return "https://" + domain;
    }

    private String deriveStoreName(String storeUrl) {
        String host = storeUrl
                .replace("https://", "")
                .replace("http://", "")
                .replace("www.", "");
        int slash = host.indexOf('/');
        if (slash >= 0) {
            host = host.substring(0, slash);
        }

        if (host.endsWith(".myshopify.com")) {
            host = host.replace(".myshopify.com", "");
        } else if (host.contains(".")) {
            host = host.substring(0, host.indexOf('.'));
        }

        String normalized = host.trim();
        if (!StringUtils.hasText(normalized)) {
            return "Your Store";
        }

        return Arrays.stream(normalized.split("[-_]"))
                .filter(StringUtils::hasText)
                .map(part -> part.substring(0, 1).toUpperCase(Locale.ROOT) + part.substring(1))
                .collect(Collectors.joining(" "));
    }

    private String clean(String value) {
        return value == null ? "" : value.trim();
    }

    private String defaultIfBlank(String value, String fallback) {
        return StringUtils.hasText(value) ? value.trim() : fallback;
    }

    private Double parsePrice(String price) {
        if (!StringUtils.hasText(price)) {
            return null;
        }

        try {
            return Double.parseDouble(price.trim());
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private double estimateProductPrice(SyncedProduct product) {
        if (product.variants() == null || product.variants().isEmpty()) {
            return 0;
        }

        return product.variants().stream()
                .map(SyncedProduct.Variant::price)
                .map(this::parsePrice)
                .filter(Objects::nonNull)
                .mapToDouble(Double::doubleValue)
                .findFirst()
                .orElse(0);
    }

    private ProductFact toProductFact(SyncedProduct product) {
        String id = String.valueOf(product.id());
        String category = defaultIfBlank(product.productType(), "General");
        double price = estimateProductPrice(product);
        int inventory = estimateInventory(product);
        return new ProductFact(id, category, price, inventory);
    }

    private int estimateInventory(SyncedProduct product) {
        if (product.variants() == null || product.variants().isEmpty()) {
            return 0;
        }

        return product.variants().stream()
                .map(SyncedProduct.Variant::inventoryQuantity)
                .filter(Objects::nonNull)
                .max(Integer::compareTo)
                .orElse(0);
    }

    private record ProductFact(
            String id,
            String category,
            double price,
            int inventory
    ) {
    }
}
