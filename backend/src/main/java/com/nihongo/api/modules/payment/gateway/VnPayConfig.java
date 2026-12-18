package com.nihongo.api.modules.payment.gateway;

import lombok.Getter;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.List;
import java.util.Set;

@Getter
@Component
public class VnPayConfig {

    private static final Set<String> DEV_ALLOWED_PROFILES = Set.of("dev", "local", "test");
    private static final Set<String> BLOCKED_PROFILES = Set.of("prod", "production", "staging");

    @Autowired(required = false)
    private Environment environment;

    @Value("${vnpay.tmn-code:}")
    private String tmnCode;

    @Value("${vnpay.hash-secret:}")
    private String hashSecret;

    @Value("${vnpay.pay-url:https://sandbox.vnpayment.vn/paymentv2/vpcpay.html}")
    private String payUrl;

    @Value("${vnpay.return-url:http://localhost:8088/api/v1/payments/vnpay/return}")
    private String returnUrl;

    @Value("${vnpay.frontend-result-url:http://localhost:3000/#/payment-result}")
    private String frontendResultUrl;

    @Value("${payment.sandbox-simulator.enabled:false}")
    private boolean sandboxSimulatorEnabled;

    @Value("${spring.profiles.active:}")
    private String activeProfiles;

    public boolean isVnPayConfigured() {
        return tmnCode != null && !tmnCode.isBlank()
                && hashSecret != null && !hashSecret.isBlank();
    }

    private List<String> resolvedProfiles() {
        if (environment != null && environment.getActiveProfiles().length > 0) {
            return Arrays.stream(environment.getActiveProfiles())
                    .map(p -> p.trim().toLowerCase())
                    .filter(p -> !p.isEmpty())
                    .toList();
        }
        if (activeProfiles == null || activeProfiles.isBlank()) {
            return List.of();
        }
        return Arrays.stream(activeProfiles.split(","))
                .map(p -> p.trim().toLowerCase())
                .filter(p -> !p.isEmpty())
                .toList();
    }

    public boolean isProdProfile() {
        return resolvedProfiles().stream().anyMatch(BLOCKED_PROFILES::contains);
    }

    /**
     * Fail-closed: chỉ cho phép Simulator / Admin Sandbox Credit khi cờ enabled=true,
     * đang chạy profile allowlist (dev/local/test) và KHÔNG có prod/production/staging.
     */
    public boolean isSimulatorAllowed() {
        if (!sandboxSimulatorEnabled) {
            return false;
        }
        List<String> profiles = resolvedProfiles();
        if (profiles.isEmpty() || profiles.stream().anyMatch(BLOCKED_PROFILES::contains)) {
            return false;
        }
        return profiles.stream().anyMatch(DEV_ALLOWED_PROFILES::contains);
    }
}
