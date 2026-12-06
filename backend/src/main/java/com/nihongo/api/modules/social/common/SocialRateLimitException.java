package com.nihongo.api.modules.social.common;

public class SocialRateLimitException extends RuntimeException {

    private final long retryAfterSeconds;

    public SocialRateLimitException(String message, long retryAfterSeconds) {
        super(message);
        this.retryAfterSeconds = Math.max(1L, retryAfterSeconds);
    }

    public long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
