package com.example.springbackend.showroom.dto;

import java.time.Instant;
import java.util.List;

public record ShowroomLayoutRationaleResponse(
        String layoutIntent,
        String summary,
        int productCount,
        List<Decision> decisions,
        Instant generatedAt
) {
    public record Decision(
            String title,
            String reason,
            String metricLabel,
            String metricValue,
            double confidence
    ) {
    }
}
