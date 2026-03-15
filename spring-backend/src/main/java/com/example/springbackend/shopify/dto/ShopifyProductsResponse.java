package com.example.springbackend.shopify.dto;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.List;

public record ShopifyProductsResponse(List<ShopifyProductDto> products) {

    public record ShopifyProductDto(
            long id,
            String title,
            String handle,
            String vendor,
            @JsonProperty("product_type") String productType,
            String status,
            List<ShopifyImageDto> images,
            List<ShopifyVariantDto> variants
    ) {
    }

    public record ShopifyImageDto(
            long id,
            String src,
            String alt
    ) {
    }

    public record ShopifyVariantDto(
            long id,
            String title,
            String price,
            @JsonProperty("compare_at_price") String compareAtPrice,
            String sku,
            @JsonProperty("inventory_quantity") Integer inventoryQuantity,
            @JsonProperty("inventory_policy") String inventoryPolicy
    ) {
    }
}
