package com.example.springbackend.shopify.dto;

import java.util.List;

public record SyncedProduct(
        long id,
        String title,
        String handle,
        String vendor,
        String productType,
        String status,
        List<Image> images,
        List<Variant> variants
) {
    public record Image(long id, String src, String alt) {
    }

    public record Variant(
            long id,
            String title,
            String price,
            String compareAtPrice,
            String sku,
            Integer inventoryQuantity,
            String inventoryPolicy
    ) {
    }
}
