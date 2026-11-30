package com.example.OpsPilot.kubernetes.service;

import com.example.OpsPilot.kubernetes.dto.PodLogDTO;
import com.example.OpsPilot.kubernetes.exception.KubernetesException;
import com.example.OpsPilot.kubernetes.util.KubernetesValidation;
import io.kubernetes.client.openapi.ApiClient;
import io.kubernetes.client.openapi.ApiException;
import io.kubernetes.client.openapi.apis.CoreV1Api;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
public class KubernetesLogService {

    private static final int MAX_TAIL_LINES = 500;
    private static final int DEFAULT_TAIL_LINES = 100;

    private final ApiClient apiClient;

    /**
     * Retrieve logs from a specific container inside a pod.
     * Enforces a hard maximum of 500 lines and validates all input parameters.
     * Never persists logs or writes raw container output into backend logs.
     */
    public PodLogDTO getPodLogs(String namespace, String podName, String container,
                                Integer tailLines, boolean previous) {
        KubernetesValidation.validateNamespaceAndPod(namespace, podName);
        KubernetesValidation.validateOptionalContainer(container);

        if (tailLines != null && tailLines <= 0) {
            throw new IllegalArgumentException("tailLines must be greater than 0");
        }
        int lines = (tailLines == null) ? DEFAULT_TAIL_LINES : Math.min(tailLines, MAX_TAIL_LINES);

        try {
            CoreV1Api api = new CoreV1Api(apiClient);

            var call = api.readNamespacedPodLog(podName, namespace);
            if (container != null && !container.isBlank()) {
                call = call.container(container);
            }
            call = call.tailLines(lines).previous(previous);

            String raw = call.execute();

            List<String> logLines = (raw == null || raw.isBlank())
                    ? List.of()
                    : Arrays.asList(raw.split("\\R"));

            return PodLogDTO.builder()
                    .namespace(namespace)
                    .podName(podName)
                    .containerName(container != null ? container : "")
                    .previous(previous)
                    .logs(logLines)
                    .retrievedAt(Instant.now().toString())
                    .dataSource("LIVE")
                    .build();

        } catch (ApiException e) {
            log.warn("Failed to get pod logs for {}/{}: HTTP {}", namespace, podName, e.getCode());
            if (e.getCode() == 404) {
                throw new KubernetesException("Pod not found: " + namespace + "/" + podName, 404, e);
            }
            String body = e.getResponseBody() != null ? e.getResponseBody().toLowerCase() : "";
            if (e.getCode() == 400) {
                if (body.contains("is not valid for pod")) {
                    throw new KubernetesException(
                            "Container not found in pod " + podName + (container != null ? ": " + container : ""), 404, e);
                }
                if (body.contains("previous terminated container") && body.contains("not found")) {
                    throw new KubernetesException(
                            "Previous container logs are not available for " + namespace + "/" + podName, 404, e);
                }
                if (body.contains("waiting to start") || body.contains("containercreating")) {
                    throw new KubernetesException(
                            "Logs are currently unavailable because the container is still starting", 400, e);
                }
                if (body.contains("container")) {
                    throw new KubernetesException(
                            "Container not found or not ready. Check container name.", 400, e);
                }
            }
            throw KubernetesClusterService.mapApiException("Failed to retrieve logs", e);
        } catch (Exception e) {
            log.error("Unexpected error retrieving logs for {}/{}: {}", namespace, podName, e.getMessage());
            throw new KubernetesException("Failed to retrieve logs: " + e.getMessage(), 503, e);
        }
    }
}
