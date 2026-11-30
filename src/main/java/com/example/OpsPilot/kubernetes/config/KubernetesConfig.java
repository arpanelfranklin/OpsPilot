package com.example.OpsPilot.kubernetes.config;

import io.kubernetes.client.openapi.ApiClient;
import io.kubernetes.client.util.ClientBuilder;
import io.kubernetes.client.util.KubeConfig;
import lombok.Getter;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.FileReader;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * Kubernetes API client configuration.
 *
 * Supports two modes controlled by {@code kubernetes.mode} property:
 *   - local      : loads ~/.kube/config and uses current context (dev/kind)
 *   - in-cluster : uses ServiceAccount token injected by Kubernetes (production)
 */
@Configuration
@Slf4j
public class KubernetesConfig {

    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int READ_TIMEOUT_MS = 15_000;

    @Value("${kubernetes.mode:local}")
    private String kubernetesMode;

    @Value("${kubernetes.kubeconfig.path:}")
    private String kubeconfigPath;

    @Value("${kubernetes.cluster-name:}")
    private String configuredClusterName;

    @Getter
    private String resolvedContextName;

    @Getter
    private boolean clientConfigured;

    @Bean
    public ApiClient apiClient() {
        io.kubernetes.client.openapi.JSON.setLenientOnJson(true);
        if ("in-cluster".equalsIgnoreCase(kubernetesMode)) {
            return buildInClusterClient();
        }
        return buildLocalClient();
    }

    private ApiClient buildLocalClient() {
        Path kubeConfigPath = resolveKubeconfigPath();
        log.info("Kubernetes mode: local — loading kubeconfig from {}", kubeConfigPath);
        if (!Files.exists(kubeConfigPath)) {
            log.warn("Kubeconfig not found at {}. Kubernetes features will report UNAVAILABLE until configured.",
                    kubeConfigPath);
            return fallbackUnconfiguredClient();
        }

        try (FileReader reader = new FileReader(kubeConfigPath.toFile())) {
            KubeConfig kubeConfig = KubeConfig.loadKubeConfig(reader);
            this.resolvedContextName = kubeConfig.getCurrentContext();
            ApiClient client = ClientBuilder.kubeconfig(kubeConfig).build();
            applyTimeouts(client);
            io.kubernetes.client.openapi.Configuration.setDefaultApiClient(client);
            this.clientConfigured = true;
            log.info("Kubernetes local client initialised successfully (context: {})", resolvedContextName);
            return client;
        } catch (Exception e) {
            log.warn("Could not load kubeconfig from {}. Kubernetes features will be unavailable: {}",
                    kubeConfigPath, e.getMessage());
            return fallbackUnconfiguredClient();
        }
    }

    private ApiClient buildInClusterClient() {
        log.info("Kubernetes mode: in-cluster — using ServiceAccount credentials");
        try {
            ApiClient client = ClientBuilder.cluster().build();
            applyTimeouts(client);
            io.kubernetes.client.openapi.Configuration.setDefaultApiClient(client);
            this.resolvedContextName = resolveConfiguredOrEnvClusterName("in-cluster");
            this.clientConfigured = true;
            log.info("Kubernetes in-cluster client initialised successfully");
            return client;
        } catch (IOException e) {
            log.warn("Could not initialize in-cluster Kubernetes client: {}", e.getMessage());
            return fallbackUnconfiguredClient();
        }
    }

    private ApiClient fallbackUnconfiguredClient() {
        this.clientConfigured = false;
        ApiClient client = new ApiClient();
        client.setBasePath("http://localhost:0");
        applyTimeouts(client);
        return client;
    }

    private void applyTimeouts(ApiClient client) {
        client.setConnectTimeout(CONNECT_TIMEOUT_MS);
        client.setReadTimeout(READ_TIMEOUT_MS);
    }

    private Path resolveKubeconfigPath() {
        if (kubeconfigPath != null && !kubeconfigPath.isBlank()) {
            return Paths.get(kubeconfigPath);
        }
        String envKubeconfig = System.getenv("KUBECONFIG");
        if (envKubeconfig != null && !envKubeconfig.isBlank()) {
            return Paths.get(envKubeconfig.split(":")[0]);
        }
        return Paths.get(System.getProperty("user.home"), ".kube", "config");
    }

    public String getEffectiveClusterName() {
        return resolveConfiguredOrEnvClusterName(resolvedContextName);
    }

    private String resolveConfiguredOrEnvClusterName(String fallback) {
        if (configuredClusterName != null && !configuredClusterName.isBlank()) {
            return configuredClusterName;
        }
        String envName = System.getenv("KUBERNETES_CLUSTER_NAME");
        if (envName != null && !envName.isBlank()) {
            return envName;
        }
        if (fallback != null && !fallback.isBlank()) {
            return fallback;
        }
        return "opspilot-cluster";
    }
}
