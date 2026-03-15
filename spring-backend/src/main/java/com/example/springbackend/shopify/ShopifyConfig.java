package com.example.springbackend.shopify;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "shopify")
public record ShopifyConfig(
        String shopDomain,
        String adminApiToken,
        String apiVersion,
        Integer productSyncLimit
) {
}
