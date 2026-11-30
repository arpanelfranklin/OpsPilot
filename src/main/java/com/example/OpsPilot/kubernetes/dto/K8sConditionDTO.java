package com.example.OpsPilot.kubernetes.dto;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class K8sConditionDTO {
    private String type;
    private String status;
    private String reason;
    private String message;
    private String lastTransitionTime;
}

