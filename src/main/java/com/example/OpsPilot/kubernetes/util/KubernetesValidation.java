package com.example.OpsPilot.kubernetes.util;

import java.util.regex.Pattern;

/**
 * Shared validation helpers for Kubernetes resource identifiers.
 */
public final class KubernetesValidation {

    private static final Pattern NAMESPACE_PATTERN = Pattern.compile("[a-z0-9][a-z0-9\\-]{0,62}");
    private static final Pattern RESOURCE_NAME_PATTERN = Pattern.compile("[a-z0-9][a-z0-9\\-.]{0,252}");
    private static final Pattern CONTAINER_PATTERN = Pattern.compile("[a-z0-9][a-z0-9\\-]{0,62}");

    private KubernetesValidation() {
    }

    public static void validateOptionalNamespace(String namespace) {
        if (namespace != null && !namespace.isBlank() && !NAMESPACE_PATTERN.matcher(namespace).matches()) {
            throw new IllegalArgumentException("Invalid namespace name");
        }
    }

    public static void validateNamespaceAndPod(String namespace, String podName) {
        if (namespace == null || namespace.isBlank()) {
            throw new IllegalArgumentException("Namespace is required");
        }
        if (podName == null || podName.isBlank()) {
            throw new IllegalArgumentException("Pod name is required");
        }
        if (!NAMESPACE_PATTERN.matcher(namespace).matches()) {
            throw new IllegalArgumentException("Invalid namespace name");
        }
        if (!RESOURCE_NAME_PATTERN.matcher(podName).matches()) {
            throw new IllegalArgumentException("Invalid pod name");
        }
    }

    public static void validateOptionalContainer(String container) {
        if (container != null && !container.isBlank() && !CONTAINER_PATTERN.matcher(container).matches()) {
            throw new IllegalArgumentException("Invalid container name");
        }
    }
}

