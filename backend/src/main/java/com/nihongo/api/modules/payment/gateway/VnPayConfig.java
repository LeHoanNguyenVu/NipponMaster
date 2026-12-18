package com.nihongo.api.modules.payment.gateway;

import lombok.Getter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Arrays;

@Getter
@Component
public class VnPayConfig {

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

    @Value("${payment.sandbox-simulator.enabled:true}")
    private boolean sandboxSimulatorEnabled;

    @Value("${spring.profiles.active:dev}")
    private String activeProfiles;

    public boolean isVnPayConfigured() {
        return tmnCode != null && !tmnCode.isBlank()
                && hashSecret != null && !hashSecret.isBlank();
    }

    public boolean isProdProfile() {
        if (activeProfiles == null || activeProfiles.isBlank()) {
            return false;
        }
        return Arrays.stream(activeProfiles.split(","))
                .map(String::trim)
                .anyMatch(p -> p.equalsIgnoreCase("prod") || p.equalsIgnoreCase("production"));
    }

    public boolean isSimulatorAllowed() {
        return sandboxSimulatorEnabled && !isProdProfile();
    }
}
