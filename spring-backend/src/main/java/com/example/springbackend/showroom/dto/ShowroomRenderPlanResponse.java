package com.example.springbackend.showroom.dto;

import java.time.Instant;
import java.util.List;

public record ShowroomRenderPlanResponse(
        String layoutIntent,
        String summary,
        List<String> heroProductIds,
        List<String> highlightProductIds,
        List<ProductPlacement> placements,
        Instant generatedAt
) {
    public record ProductPlacement(
            String productId,
            String zone,
            String priority
    ) {
    }
}
