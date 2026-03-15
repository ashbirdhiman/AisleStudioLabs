package com.example.springbackend.controller;

import com.example.springbackend.shopify.ShopifySyncService;
import com.example.springbackend.shopify.dto.ShopifySyncRequest;
import com.example.springbackend.shopify.dto.SyncResponses;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/shopify")
@CrossOrigin(origins = "*")
public class ShopifySyncController {

    private final ShopifySyncService shopifySyncService;

    public ShopifySyncController(ShopifySyncService shopifySyncService) {
        this.shopifySyncService = shopifySyncService;
    }

    @PostMapping("/sync")
    public ResponseEntity<SyncResponses.SyncResult> syncProducts(@RequestBody(required = false) ShopifySyncRequest request) {
        try {
            return ResponseEntity.ok(shopifySyncService.syncProducts(request));
        } catch (IllegalStateException ex) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(new SyncResponses.SyncResult(false, ex.getMessage(), 0, null));
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.BAD_GATEWAY)
                    .body(new SyncResponses.SyncResult(false, "Shopify sync failed: " + ex.getMessage(), 0, null));
        }
    }

    @GetMapping("/products")
    public SyncResponses.ProductListResponse getProducts() {
        return shopifySyncService.getCachedProducts();
    }
}
