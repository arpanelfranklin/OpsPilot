package com.example.OpsPilot.kubernetes.service;

import com.example.OpsPilot.kubernetes.dto.K8sEventDTO;
import com.example.OpsPilot.kubernetes.exception.KubernetesException;
import com.example.OpsPilot.kubernetes.util.KubernetesValidation;
import io.kubernetes.client.openapi.ApiClient;
import io.kubernetes.client.openapi.ApiException;
import io.kubernetes.client.openapi.apis.CoreV1Api;
import io.kubernetes.client.openapi.models.CoreV1Event;
import io.kubernetes.client.openapi.models.CoreV1EventList;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

@Service
@RequiredArgsConstructor
@Slf4j
public class KubernetesEventService {

    private final ApiClient apiClient;

    /** List events for a namespace, or all namespaces if namespace is blank. */
    public List<K8sEventDTO> listEvents(String namespace) {
        KubernetesValidation.validateOptionalNamespace(namespace);
        try {
            CoreV1Api api = new CoreV1Api(apiClient);
            CoreV1EventList list = (namespace != null && !namespace.isBlank())
                    ? api.listNamespacedEvent(namespace).execute()
                    : api.listEventForAllNamespaces().execute();

            return list.getItems().stream()
                    .map(this::toDTO)
                    .sorted(Comparator.comparing(this::sortInstant, Comparator.nullsLast(Comparator.reverseOrder())))
                    .toList();
        } catch (ApiException e) {
            log.error("Failed to list events: {} {}", e.getCode(), e.getResponseBody());
            throw KubernetesClusterService.mapApiException("Failed to list events", e);
        } catch (Exception e) {
            log.error("Unexpected error listing events", e);
            throw new KubernetesException("Failed to list events: " + e.getMessage(), 503, e);
        }
    }

    /** List events for a specific pod within a namespace. */
    public List<K8sEventDTO> listPodEvents(String namespace, String podName) {
        KubernetesValidation.validateNamespaceAndPod(namespace, podName);
        String expectedInvolvedObj = "Pod/" + podName;

        return listEvents(namespace).stream()
                .filter(e -> expectedInvolvedObj.equals(e.getInvolvedObject()))
                .toList();
    }

    private Instant sortInstant(K8sEventDTO dto) {
        String candidate = dto.getLastTimestamp() != null ? dto.getLastTimestamp() : dto.getFirstTimestamp();
        if (candidate == null || candidate.isBlank()) {
            return null;
        }
        try {
            return OffsetDateTime.parse(candidate).toInstant();
        } catch (Exception ignored) {
            try {
                return Instant.parse(candidate);
            } catch (Exception ignoredAgain) {
                return null;
            }
        }
    }

    private K8sEventDTO toDTO(CoreV1Event event) {
        var meta = Objects.requireNonNull(event.getMetadata());

        // Handle legacy timestamps, newer eventTime, series.lastObservedTime, and creationTimestamp
        String lastTs = null;
        if (event.getLastTimestamp() != null) {
            lastTs = event.getLastTimestamp().toString();
        } else if (event.getSeries() != null && event.getSeries().getLastObservedTime() != null) {
            lastTs = event.getSeries().getLastObservedTime().toString();
        } else if (event.getEventTime() != null) {
            lastTs = event.getEventTime().toString();
        } else if (meta.getCreationTimestamp() != null) {
            lastTs = meta.getCreationTimestamp().toString();
        }

        String firstTs = null;
        if (event.getFirstTimestamp() != null) {
            firstTs = event.getFirstTimestamp().toString();
        } else if (event.getEventTime() != null) {
            firstTs = event.getEventTime().toString();
        } else if (meta.getCreationTimestamp() != null) {
            firstTs = meta.getCreationTimestamp().toString();
        }

        String involvedObj = null;
        if (event.getInvolvedObject() != null) {
            involvedObj = event.getInvolvedObject().getKind() + "/" + event.getInvolvedObject().getName();
        }

        String reportingComponent = event.getReportingComponent();
        if ((reportingComponent == null || reportingComponent.isBlank()) && event.getSource() != null) {
            reportingComponent = event.getSource().getComponent();
        }

        return K8sEventDTO.builder()
                .name(meta.getName())
                .namespace(meta.getNamespace())
                .involvedObject(involvedObj)
                .reason(event.getReason())
                .message(event.getMessage())
                .type(event.getType() != null ? event.getType() : "Normal")
                .count(event.getCount() != null ? event.getCount() : 1)
                .firstTimestamp(firstTs)
                .lastTimestamp(lastTs)
                .reportingComponent(reportingComponent)
                .build();
    }
}
