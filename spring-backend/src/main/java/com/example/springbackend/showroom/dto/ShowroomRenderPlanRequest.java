package com.example.springbackend.showroom.dto;

public record ShowroomRenderPlanRequest(
        String layoutIntent,
        Integer maxHeroProducts
) {
}
