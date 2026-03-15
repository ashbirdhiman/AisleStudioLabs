package com.example.springbackend.showroom;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "logo.dev")
public record LogoDevConfig(
        String publicKey
) {
}
