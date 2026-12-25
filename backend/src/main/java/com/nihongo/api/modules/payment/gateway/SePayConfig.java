package com.nihongo.api.modules.payment.gateway;

import lombok.Getter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

@Getter
@Component
public class SePayConfig {

    @Value("${sepay.bank-code:}")
    private String bankCode;

    @Value("${sepay.bank-account:}")
    private String bankAccount;

    @Value("${sepay.account-name:}")
    private String accountName;

    @Value("${sepay.webhook-secret:}")
    private String webhookSecret;

    @Value("${sepay.qr-base-url:https://qr.sepay.vn/img}")
    private String qrBaseUrl;

    public boolean isConfigured() {
        return bankCode != null && !bankCode.isBlank()
                && bankAccount != null && !bankAccount.isBlank()
                && webhookSecret != null && !webhookSecret.isBlank();
    }

    public String buildQrUrl(long amountVnd, String txnRef) {
        String base = (qrBaseUrl == null || qrBaseUrl.isBlank()) ? "https://qr.sepay.vn/img" : qrBaseUrl.trim();
        return base
                + "?acc=" + enc(bankAccount.trim())
                + "&bank=" + enc(bankCode.trim())
                + "&amount=" + amountVnd
                + "&des=" + enc(txnRef.trim())
                + "&template=compact";
    }

    private static String enc(String val) {
        return URLEncoder.encode(val, StandardCharsets.UTF_8);
    }
}
