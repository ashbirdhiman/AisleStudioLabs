package com.example.springbackend.showroom.dto;

public record ShowroomLayoutRationaleRequest(
        String layoutIntent,
        Integer maxDecisions
) {
}
