package com.example.springbackend.shopify.dto;

public record ShopifySyncRequest(
        String shopUrl,
        String adminApiToken,
        String apiVersion,
        Integer productSyncLimit
) {
}
