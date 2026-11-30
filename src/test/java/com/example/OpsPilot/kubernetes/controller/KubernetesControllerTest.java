package com.example.OpsPilot.kubernetes.controller;

import com.example.OpsPilot.kubernetes.dto.*;
import com.example.OpsPilot.kubernetes.exception.KubernetesException;
import com.example.OpsPilot.kubernetes.exception.KubernetesExceptionHandler;
import com.example.OpsPilot.kubernetes.service.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(KubernetesController.class)
@Import(KubernetesExceptionHandler.class)
class KubernetesControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean private KubernetesClusterService clusterService;
    @MockBean private KubernetesNamespaceService namespaceService;
    @MockBean private KubernetesWorkloadService workloadService;
    @MockBean private KubernetesLogService logService;
    @MockBean private KubernetesEventService eventService;

    @Test
    void getConnectionReturnsConnectedPayload() throws Exception {
        when(clusterService.checkConnection()).thenReturn(K8sConnectionDTO.builder()
                .connected(true)
                .clusterName("kind-opspilot-demo")
                .kubernetesVersion("v1.31.0")
                .dataSource("LIVE")
                .message("Successfully connected to Kubernetes")
                .build());

        mockMvc.perform(get("/api/v1/kubernetes/connection"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.connected").value(true))
                .andExpect(jsonPath("$.clusterName").value("kind-opspilot-demo"))
                .andExpect(jsonPath("$.dataSource").value("LIVE"));
    }

    @Test
    void getNamespacesAndNodesReturnLists() throws Exception {
        when(namespaceService.listNamespaces()).thenReturn(List.of(
                K8sNamespaceDTO.builder().name("opspilot-demo").status("Active").build()));
        when(clusterService.listNodes()).thenReturn(List.of(
                K8sNodeDTO.builder().name("opspilot-demo-control-plane").status("Ready").roles("control-plane").build()));

        mockMvc.perform(get("/api/v1/kubernetes/namespaces"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("opspilot-demo"));

        mockMvc.perform(get("/api/v1/kubernetes/nodes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("Ready"));
    }

    @Test
    void getPodDetails404WhenMissingDoesNotExposeStackTrace() throws Exception {
        when(workloadService.getPodDetails("opspilot-demo", "missing-pod"))
                .thenThrow(new KubernetesException("Pod not found: opspilot-demo/missing-pod", 404));

        mockMvc.perform(get("/api/v1/kubernetes/pods/opspilot-demo/missing-pod"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Pod not found: opspilot-demo/missing-pod"))
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.trace").doesNotExist());
    }

    @Test
    void forbiddenFromK8sReturns403AndUnavailableReturns503() throws Exception {
        when(namespaceService.listNamespaces())
                .thenThrow(new KubernetesException("Forbidden", 403));

        mockMvc.perform(get("/api/v1/kubernetes/namespaces"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403));

        when(workloadService.listPods("opspilot-demo"))
                .thenThrow(new KubernetesException("Cluster unreachable", 503));

        mockMvc.perform(get("/api/v1/kubernetes/pods").param("namespace", "opspilot-demo"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value(503));
    }

    @Test
    void getPodLogsAndEventsWorkAndRejectBadInput() throws Exception {
        when(logService.getPodLogs("opspilot-demo", "demo-failed-worker", "worker", 200, true))
                .thenReturn(PodLogDTO.builder()
                        .namespace("opspilot-demo")
                        .podName("demo-failed-worker")
                        .containerName("worker")
                        .previous(true)
                        .logs(List.of("[ERROR] Connection refused"))
                        .dataSource("LIVE")
                        .build());

        mockMvc.perform(get("/api/v1/kubernetes/pods/opspilot-demo/demo-failed-worker/logs")
                        .param("container", "worker")
                        .param("tailLines", "200")
                        .param("previous", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.previous").value(true))
                .andExpect(jsonPath("$.logs[0]").value("[ERROR] Connection refused"));

        when(logService.getPodLogs("BAD_NS", "demo-failed-worker", null, 100, false))
                .thenThrow(new IllegalArgumentException("Invalid namespace name"));

        mockMvc.perform(get("/api/v1/kubernetes/pods/BAD_NS/demo-failed-worker/logs"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid namespace name"));
    }

    @Test
    void kubernetesApiIsStrictlyReadOnly() throws Exception {
        mockMvc.perform(delete("/api/v1/kubernetes/pods/opspilot-demo/demo-backend"))
                .andExpect(status().isMethodNotAllowed());
        mockMvc.perform(post("/api/v1/kubernetes/deployments"))
                .andExpect(status().isMethodNotAllowed());
    }
}

