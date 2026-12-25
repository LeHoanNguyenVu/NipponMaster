package com.nihongo.api.common.security;

import jakarta.servlet.DispatcherType;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

/**
 * Cấu hình bảo mật cho toàn bộ ứng dụng.
 * Tích hợp JWT filter để bảo vệ các API cần đăng nhập.
 */
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session ->
                        session.sessionCreationPolicy(SessionCreationPolicy.STATELESS)
                )
                .authorizeHttpRequests(auth -> auth
                        // Cho phép async dispatch của SseEmitter sau khi request gốc đã được xác thực
                        .dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll()
                        // Các endpoint công khai (không cần đăng nhập)
                        .requestMatchers("/api/v1/auth/**").permitAll()
                        .requestMatchers("/api/v1/public/**").permitAll()

                        // Swagger UI
                        .requestMatchers(
                                "/swagger-ui/**",
                                "/swagger-ui.html",
                                "/v3/api-docs/**",
                                "/v3/api-docs.yaml"
                        ).permitAll()

                        // Cho phép truy cập Kanji, Grammar, Flashcards (lộ trình, bài tập, tra cứu, submit bài test)
                        .requestMatchers("/api/v1/kanjis/**").permitAll()
                        .requestMatchers("/api/v1/kanji/**").permitAll()
                        .requestMatchers("/api/v1/flashcards/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/grammars/**").permitAll()
                        .requestMatchers("/api/v1/grammar-lessons/**").permitAll()
                        .requestMatchers("/api/v1/tts/**").permitAll()

                        // Cho phép xem cấu trúc đề thi (không cần login, submit thì cần)
                        .requestMatchers(HttpMethod.GET, "/api/v1/exams/**").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/placement-test/questions").permitAll()

                        // Cho phép xem danh sách gói học (public pricing) và callback VNPay/SePay (verify bằng chữ ký HMAC)
                        .requestMatchers(HttpMethod.GET, "/api/v1/subscriptions/plans").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/subscriptions/trial-status").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/payments/vnpay/return", "/api/v1/payments/vnpay/ipn").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/payments/sepay/webhook").permitAll()

                        // Cho phép thử nghiệm vẽ Kanji Canvas & OCR
                        .requestMatchers("/api/v1/kanjis/canvas/**").permitAll()

                        // Phân tích cú pháp câu AI & Dịch thuật AI
                        .requestMatchers("/api/v1/sentence-breakdown/**").permitAll()
                        .requestMatchers("/api/v1/translate/**").permitAll()

                        // WebSocket phòng học Online (xác thực chặt bằng one-time ticket Redis trong MeetSignalingHandler)
                        .requestMatchers("/ws/meet/**").permitAll()

                        // Admin RAG, Reading Room, Dashboard & Consoles: bắt buộc quyền ADMIN
                        .requestMatchers("/api/v1/ai/rag/**").hasRole("ADMIN")
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")

                        // Không gian Giảng viên: bắt buộc quyền TEACHER hoặc ADMIN
                        .requestMatchers("/api/v1/teacher/**").hasAnyRole("TEACHER", "ADMIN")

                        // Tất cả endpoint còn lại yêu cầu đăng nhập
                        .anyRequest().authenticated()
                )
                // Thêm JWT filter trước UsernamePasswordAuthenticationFilter
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
