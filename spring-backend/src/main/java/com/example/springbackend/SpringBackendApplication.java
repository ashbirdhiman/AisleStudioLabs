package com.example.springbackend;

import com.example.springbackend.shopify.ShopifyConfig;
import com.example.springbackend.showroom.LogoDevConfig;
import com.example.springbackend.showroom.OpenAiConfig;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication
@EnableConfigurationProperties({ShopifyConfig.class, OpenAiConfig.class, LogoDevConfig.class})
public class SpringBackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(SpringBackendApplication.class, args);
    }

}
