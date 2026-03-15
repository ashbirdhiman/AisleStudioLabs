package com.example.springbackend.showroom.dto;

import java.util.List;

public record ShowroomConfigResponse(
        Store store,
        List<Product> products,
        AiInsights aiInsights
) {
    public record Store(
            String name,
            String url,
            String logoUrl
    ) {
    }

    public record Product(
            String id,
            String title,
            String url,
            String imageUrl,
            String colorHex
    ) {
    }

    public record AiInsights(
            String tagline,
            String themeName,
            String brandCopy,
            List<String> palette,
            List<String> featuredProductIds
    ) {
    }
}
