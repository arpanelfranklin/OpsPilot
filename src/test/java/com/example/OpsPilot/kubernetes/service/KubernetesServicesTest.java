package com.example.OpsPilot.kubernetes.service;

import com.example.OpsPilot.kubernetes.dto.*;
import com.example.OpsPilot.kubernetes.exception.KubernetesException;
import com.example.OpsPilot.kubernetes.mapper.DeploymentMapper;
import com.example.OpsPilot.kubernetes.mapper.NodeMapper;
import com.example.OpsPilot.kubernetes.mapper.PodMapper;
import io.kubernetes.client.openapi.ApiClient;
import io.kubernetes.client.openapi.ApiException;
import io.kubernetes.client.openapi.ApiResponse;
import io.kubernetes.client.openapi.Pair;
import io.kubernetes.client.openapi.models.*;
import okhttp3.Call;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.lang.reflect.Type;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class KubernetesServicesTest {

    @Mock
    private ApiClient apiClient;

    @Mock
    private Call mockCall;

    private KubernetesClusterService clusterService;
    private KubernetesNamespaceService namespaceService;
    private KubernetesWorkloadService workloadService;
    private KubernetesLogService logService;
    private KubernetesEventService eventService;

    @BeforeEach
    void setUp() {
        clusterService = new KubernetesClusterService(apiClient, new NodeMapper());
        namespaceService = new KubernetesNamespaceService(apiClient);
        workloadService = new KubernetesWorkloadService(apiClient, new PodMapper(), new DeploymentMapper());
        logService = new KubernetesLogService(apiClient);
        eventService = new KubernetesEventService(apiClient);
    }

    private void stubBuildCall() throws ApiException {
        lenient().when(apiClient.escapeString(any())).thenAnswer(inv -> inv.getArgument(0));
        lenient().when(apiClient.parameterToString(any())).thenCallRealMethod();
        lenient().when(apiClient.parameterToPair(anyString(), any())).thenCallRealMethod();
        when(apiClient.buildCall(any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any()))
                .thenReturn(mockCall);
    }

    @Test
    void checkConnectionSuccessReturnsLiveStatus() throws ApiException {
        stubBuildCall();
        VersionInfo version = new VersionInfo().gitVersion("v1.31.0");
        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenReturn(new ApiResponse<>(200, Map.of(), version));

        K8sConnectionDTO res = clusterService.checkConnection();

        assertThat(res.isConnected()).isTrue();
        assertThat(res.getKubernetesVersion()).isEqualTo("v1.31.0");
        assertThat(res.getDataSource()).isEqualTo("LIVE");
    }

    @Test
    void checkConnectionFailureReturnsUnavailableWithoutThrowing() throws ApiException {
        stubBuildCall();
        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenThrow(new ApiException(503, "connection refused"));

        K8sConnectionDTO res = clusterService.checkConnection();

        assertThat(res.isConnected()).isFalse();
        assertThat(res.getDataSource()).isEqualTo("UNAVAILABLE");
        assertThat(res.getMessage()).contains("Unable to connect");
    }

    @Test
    void listNamespacesReturnsMappedNamespaces() throws ApiException {
        stubBuildCall();
        V1NamespaceList nsList = new V1NamespaceList().items(List.of(
                new V1Namespace()
                        .metadata(new V1ObjectMeta().name("opspilot-demo"))
                        .status(new V1NamespaceStatus().phase("Active"))));
        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenReturn(new ApiResponse<>(200, Map.of(), nsList));

        List<K8sNamespaceDTO> result = namespaceService.listNamespaces();

        assertThat(result).hasSize(1);
        assertThat(result.getFirst().getName()).isEqualTo("opspilot-demo");
        assertThat(result.getFirst().getStatus()).isEqualTo("Active");
    }

    @Test
    void listPodsByNamespaceMapsPods() throws ApiException {
        stubBuildCall();
        V1PodList podList = new V1PodList().items(List.of(
                new V1Pod()
                        .metadata(new V1ObjectMeta().name("demo-backend-1").namespace("opspilot-demo"))
                        .spec(new V1PodSpec().nodeName("worker-1").containers(List.of()))
                        .status(new V1PodStatus().phase("Running"))));
        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenReturn(new ApiResponse<>(200, Map.of(), podList));

        List<K8sPodDTO> pods = workloadService.listPods("opspilot-demo");

        assertThat(pods).hasSize(1);
        assertThat(pods.getFirst().getName()).isEqualTo("demo-backend-1");
        assertThat(pods.getFirst().getDisplayStatus()).isEqualTo("Running");
    }

    @Test
    void listPodsRejectsInvalidNamespace() {
        assertThatThrownBy(() -> workloadService.listPods("INVALID_NS!"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Invalid namespace name");
    }

    @Test
    void getPodDetailsThrows404WhenMissing() throws ApiException {
        stubBuildCall();
        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenThrow(new ApiException(404, Map.of(), "{\"message\":\"pods \\\"missing\\\" not found\"}"));

        assertThatThrownBy(() -> workloadService.getPodDetails("opspilot-demo", "missing"))
                .isInstanceOf(KubernetesException.class)
                .extracting("httpStatus")
                .isEqualTo(404);
    }

    @Test
    void listDeploymentsAndServicesMapSuccessfully() throws ApiException {
        stubBuildCall();
        V1DeploymentList deployments = new V1DeploymentList().items(List.of(
                new V1Deployment()
                        .metadata(new V1ObjectMeta().name("demo-frontend").namespace("opspilot-demo"))
                        .spec(new V1DeploymentSpec().replicas(1).template(new V1PodTemplateSpec().spec(new V1PodSpec())))
                        .status(new V1DeploymentStatus().readyReplicas(1))));
        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenReturn(new ApiResponse<>(200, Map.of(), deployments));

        List<K8sDeploymentDTO> depResult = workloadService.listDeployments("opspilot-demo");
        assertThat(depResult).hasSize(1);
        assertThat(depResult.getFirst().getName()).isEqualTo("demo-frontend");

        V1ServiceList services = new V1ServiceList().items(List.of(
                new V1Service()
                        .metadata(new V1ObjectMeta().name("demo-frontend").namespace("opspilot-demo"))
                        .spec(new V1ServiceSpec().type("ClusterIP").clusterIP("10.96.0.10")
                                .ports(List.of(new V1ServicePort().port(80).protocol("TCP"))))));
        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenReturn(new ApiResponse<>(200, Map.of(), services));

        List<K8sServiceDTO> svcResult = workloadService.listServices("opspilot-demo");
        assertThat(svcResult).hasSize(1);
        assertThat(svcResult.getFirst().getPorts()).containsExactly("80:-/TCP");
    }

    @Test
    @SuppressWarnings("unchecked")
    void getPodLogsCapsTailLinesAt500AndSupportsPrevious() throws ApiException {
        stubBuildCall();
        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenReturn(new ApiResponse<>(200, Map.of(), "[WORKER] Starting\n[ERROR] Connection refused"));

        PodLogDTO logs = logService.getPodLogs("opspilot-demo", "demo-failed-worker-1", "worker", 2000, true);

        assertThat(logs.getLogs()).containsExactly("[WORKER] Starting", "[ERROR] Connection refused");
        assertThat(logs.isPrevious()).isTrue();
        assertThat(logs.getContainerName()).isEqualTo("worker");
        assertThat(logs.getDataSource()).isEqualTo("LIVE");

        ArgumentCaptor<List<Pair>> queryCaptor = ArgumentCaptor.forClass(List.class);
        verify(apiClient).buildCall(any(), any(), any(), queryCaptor.capture(), any(), any(), any(), any(), any(), any(), any());
        List<Pair> queryParams = queryCaptor.getValue();
        assertThat(queryParams).anySatisfy(p -> {
            assertThat(p.getName()).isEqualTo("tailLines");
            assertThat(p.getValue()).isEqualTo("500");
        });
        assertThat(queryParams).anySatisfy(p -> {
            assertThat(p.getName()).isEqualTo("previous");
            assertThat(p.getValue()).isEqualTo("true");
        });
    }

    @Test
    void getPodLogsRejectsInvalidTailLinesAndContainerNotFound() throws ApiException {
        assertThatThrownBy(() -> logService.getPodLogs("opspilot-demo", "demo-pod", "worker", 0, false))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("tailLines");

        stubBuildCall();
        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenThrow(new ApiException(400, Map.of(), "{\"message\":\"container nonexistent is not valid for pod demo-pod\"}"));

        assertThatThrownBy(() -> logService.getPodLogs("opspilot-demo", "demo-pod", "nonexistent", 100, false))
                .isInstanceOf(KubernetesException.class)
                .extracting("httpStatus")
                .isEqualTo(404);
    }

    @Test
    void listEventsSortsNewestFirstAndHandlesEventTimeFallback() throws ApiException {
        stubBuildCall();
        CoreV1Event older = new CoreV1Event()
                .metadata(new V1ObjectMeta().name("ev-old").namespace("opspilot-demo"))
                .involvedObject(new V1ObjectReference().kind("Pod").name("demo-failed-worker-1"))
                .type("Normal")
                .reason("Scheduled")
                .lastTimestamp(OffsetDateTime.parse("2026-11-27T10:00:00Z"));
        CoreV1Event newer = new CoreV1Event()
                .metadata(new V1ObjectMeta().name("ev-new").namespace("opspilot-demo"))
                .involvedObject(new V1ObjectReference().kind("Pod").name("demo-failed-worker-1"))
                .type("Warning")
                .reason("BackOff")
                .eventTime(OffsetDateTime.parse("2026-11-27T10:05:00Z"));
        CoreV1Event otherPod = new CoreV1Event()
                .metadata(new V1ObjectMeta().name("ev-other").namespace("opspilot-demo"))
                .involvedObject(new V1ObjectReference().kind("Pod").name("demo-failed-worker-10"))
                .type("Normal")
                .reason("Pulled")
                .lastTimestamp(OffsetDateTime.parse("2026-11-27T10:06:00Z"));

        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenReturn(new ApiResponse<>(200, Map.of(), new CoreV1EventList().items(List.of(older, newer, otherPod))));

        List<K8sEventDTO> allEvents = eventService.listEvents("opspilot-demo");
        assertThat(allEvents).extracting(K8sEventDTO::getName)
                .containsExactly("ev-other", "ev-new", "ev-old");

        List<K8sEventDTO> podEvents = eventService.listPodEvents("opspilot-demo", "demo-failed-worker-1");
        assertThat(podEvents).extracting(K8sEventDTO::getName)
                .containsExactly("ev-new", "ev-old");
    }

    @Test
    void authorizationErrorPropagates403() throws ApiException {
        stubBuildCall();
        when(apiClient.execute(eq(mockCall), any(Type.class)))
                .thenThrow(new ApiException(403, Map.of(), "Forbidden"));

        assertThatThrownBy(() -> namespaceService.listNamespaces())
                .isInstanceOf(KubernetesException.class)
                .extracting("httpStatus")
                .isEqualTo(403);
    }
}
