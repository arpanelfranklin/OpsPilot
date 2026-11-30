package com.example.OpsPilot.kubernetes.mapper;

import com.example.OpsPilot.kubernetes.dto.K8sDeploymentDTO;
import com.example.OpsPilot.kubernetes.dto.K8sNodeDTO;
import com.example.OpsPilot.kubernetes.dto.K8sPodDTO;
import io.kubernetes.client.custom.Quantity;
import io.kubernetes.client.openapi.models.*;
import org.junit.jupiter.api.Test;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class KubernetesMappersTest {

    private final PodMapper podMapper = new PodMapper();
    private final DeploymentMapper deploymentMapper = new DeploymentMapper();
    private final NodeMapper nodeMapper = new NodeMapper();

    @Test
    void podMapperMapsCrashLoopBackOffWaitingReasonAndConditions() {
        V1Pod pod = new V1Pod()
                .metadata(new V1ObjectMeta()
                        .name("demo-failed-worker-abc")
                        .namespace("opspilot-demo")
                        .creationTimestamp(OffsetDateTime.parse("2026-11-27T10:00:00Z"))
                        .labels(Map.of("app", "demo-failed-worker")))
                .spec(new V1PodSpec()
                        .nodeName("kind-worker")
                        .containers(List.of(new V1Container()
                                .name("worker")
                                .image("busybox:1.36")
                                .resources(new V1ResourceRequirements()
                                        .requests(Map.of("cpu", Quantity.fromString("10m")))
                                        .limits(Map.of("memory", Quantity.fromString("32Mi")))))))
                .status(new V1PodStatus()
                        .phase("Running")
                        .podIP("10.244.0.15")
                        .conditions(List.of(new V1PodCondition()
                                .type("Ready")
                                .status("False")
                                .reason("ContainersNotReady")))
                        .containerStatuses(List.of(new V1ContainerStatus()
                                .name("worker")
                                .ready(false)
                                .restartCount(4)
                                .state(new V1ContainerState()
                                        .waiting(new V1ContainerStateWaiting()
                                                .reason("CrashLoopBackOff")
                                                .message("back-off 40s restarting failed container"))))));

        K8sPodDTO dto = podMapper.toDTO(pod);

        assertThat(dto.getName()).isEqualTo("demo-failed-worker-abc");
        assertThat(dto.getNamespace()).isEqualTo("opspilot-demo");
        assertThat(dto.getPhase()).isEqualTo("Running");
        assertThat(dto.getDisplayStatus()).isEqualTo("CrashLoopBackOff");
        assertThat(dto.getRestartCount()).isEqualTo(4);
        assertThat(dto.isReady()).isFalse();
        assertThat(dto.getContainers()).hasSize(1);
        assertThat(dto.getContainers().getFirst().getState()).isEqualTo("Waiting");
        assertThat(dto.getContainers().getFirst().getWaitingReason()).isEqualTo("CrashLoopBackOff");
        assertThat(dto.getContainers().getFirst().getResourceRequests()).containsEntry("cpu", "10m");
        assertThat(dto.getContainers().getFirst().getResourceLimits()).containsEntry("memory", "32Mi");
        assertThat(dto.getConditions()).hasSize(1);
        assertThat(dto.getConditions().getFirst().getType()).isEqualTo("Ready");
        assertThat(dto.getConditions().getFirst().getStatus()).isEqualTo("False");
    }

    @Test
    void nodeMapperDerivesReadinessAndRolesFromConditionsAndLabels() {
        V1Node node = new V1Node()
                .metadata(new V1ObjectMeta()
                        .name("opspilot-demo-control-plane")
                        .labels(Map.of("node-role.kubernetes.io/control-plane", "")))
                .status(new V1NodeStatus()
                        .conditions(List.of(new V1NodeCondition().type("Ready").status("True")))
                        .capacity(Map.of("cpu", Quantity.fromString("4"), "memory", Quantity.fromString("8Gi")))
                        .allocatable(Map.of("cpu", Quantity.fromString("4"), "pods", Quantity.fromString("110")))
                        .nodeInfo(new V1NodeSystemInfo()
                                .kubeletVersion("v1.31.0")
                                .operatingSystem("linux")
                                .architecture("arm64")));

        K8sNodeDTO dto = nodeMapper.toDTO(node);

        assertThat(dto.getName()).isEqualTo("opspilot-demo-control-plane");
        assertThat(dto.getStatus()).isEqualTo("Ready");
        assertThat(dto.getRoles()).isEqualTo("control-plane");
        assertThat(dto.getKubeletVersion()).isEqualTo("v1.31.0");
        assertThat(dto.getCapacity()).containsEntry("cpu", "4");
        assertThat(dto.getAllocatable()).containsEntry("pods", "110");
    }

    @Test
    void deploymentMapperMapsReplicaCountsImagesAndConditions() {
        V1Deployment deployment = new V1Deployment()
                .metadata(new V1ObjectMeta().name("demo-backend").namespace("opspilot-demo"))
                .spec(new V1DeploymentSpec()
                        .replicas(2)
                        .template(new V1PodTemplateSpec()
                                .spec(new V1PodSpec()
                                        .containers(List.of(new V1Container().name("httpd").image("httpd:2.4-alpine"))))))
                .status(new V1DeploymentStatus()
                        .readyReplicas(2)
                        .availableReplicas(2)
                        .updatedReplicas(2)
                        .conditions(List.of(
                                new V1DeploymentCondition().type("Progressing").status("True"),
                                new V1DeploymentCondition().type("Available").status("True"))));

        K8sDeploymentDTO dto = deploymentMapper.toDTO(deployment);

        assertThat(dto.getName()).isEqualTo("demo-backend");
        assertThat(dto.getDesiredReplicas()).isEqualTo(2);
        assertThat(dto.getReadyReplicas()).isEqualTo(2);
        assertThat(dto.getImages()).containsExactly("httpd:2.4-alpine");
        assertThat(dto.getCondition()).isEqualTo("Available");
        assertThat(dto.getConditions()).hasSize(2);
    }
}

