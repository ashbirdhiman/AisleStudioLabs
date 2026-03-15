package com.example.springbackend.controller;

import com.example.springbackend.showroom.ShowroomConfigService;
import com.example.springbackend.showroom.dto.ShowroomConfigResponse;
import com.example.springbackend.showroom.dto.ShowroomLayoutRationaleRequest;
import com.example.springbackend.showroom.dto.ShowroomLayoutRationaleResponse;
import com.example.springbackend.showroom.dto.ShowroomRenderPlanRequest;
import com.example.springbackend.showroom.dto.ShowroomRenderPlanResponse;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/showroom")
@CrossOrigin(origins = "*")
public class ShowroomController {

    private final ShowroomConfigService showroomConfigService;

    public ShowroomController(ShowroomConfigService showroomConfigService) {
        this.showroomConfigService = showroomConfigService;
    }

    @GetMapping("/config")
    public ShowroomConfigResponse getShowroomConfig() {
        return showroomConfigService.getShowroomConfig();
    }

    @PostMapping("/layout-rationale")
    public ShowroomLayoutRationaleResponse getLayoutRationale(
            @RequestBody(required = false) ShowroomLayoutRationaleRequest request
    ) {
        return showroomConfigService.getLayoutRationale(request);
    }

    @PostMapping("/render-plan")
    public ShowroomRenderPlanResponse getRenderPlan(
            @RequestBody(required = false) ShowroomRenderPlanRequest request
    ) {
        return showroomConfigService.getRenderPlan(request);
    }
}
