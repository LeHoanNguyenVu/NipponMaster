package com.nihongo.api.modules.teacher.meet;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Configuration
@EnableWebSocket
@RequiredArgsConstructor
public class MeetWebSocketConfig implements WebSocketConfigurer {

    private final MeetSignalingHandler meetSignalingHandler;

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(meetSignalingHandler, "/ws/meet/{roomCode}")
                .setAllowedOriginPatterns("http://localhost:*", "http://127.0.0.1:*", "https://*.nipponmaster.*");
    }
}
