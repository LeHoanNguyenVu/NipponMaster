package com.nihongo.api.modules.teacher.meet;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

import java.util.Arrays;

@Configuration
@EnableWebSocket
@RequiredArgsConstructor
public class MeetWebSocketConfig implements WebSocketConfigurer {

    private final MeetSignalingHandler meetSignalingHandler;

    @Value("${meet.ws.allowed-origins:http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173}")
    private String allowedOriginsCsv;

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        String[] origins = Arrays.stream(allowedOriginsCsv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toArray(String[]::new);
        registry.addHandler(meetSignalingHandler, "/ws/meet/{roomCode}")
                .setAllowedOrigins(origins);
    }

    @Bean
    public ServletServerContainerFactoryBean createMeetWebSocketContainer() {
        ServletServerContainerFactoryBean container = new ServletServerContainerFactoryBean();
        container.setMaxTextMessageBufferSize(65_536);
        container.setMaxBinaryMessageBufferSize(16_384);
        container.setMaxSessionIdleTimeout(1_800_000L);
        return container;
    }
}
