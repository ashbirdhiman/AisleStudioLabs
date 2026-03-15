package com.example.springbackend.shopify.dto;

import java.time.Instant;
import java.util.List;

public class SyncResponses {

    public record SyncResult(
            boolean success,
            String message,
            int syncedCount,
            Instant syncedAt
    ) {
    }

    public record ProductListResponse(
            int count,
            Instant lastSyncedAt,
            List<SyncedProduct> products
    ) {
    }
}
