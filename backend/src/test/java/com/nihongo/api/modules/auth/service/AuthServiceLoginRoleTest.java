package com.nihongo.api.modules.auth.service;

import com.nihongo.api.common.exception.BusinessException;
import com.nihongo.api.common.security.JwtBlacklistService;
import com.nihongo.api.common.security.JwtTokenProvider;
import com.nihongo.api.modules.auth.dto.AuthResponse;
import com.nihongo.api.modules.auth.dto.LoginRequest;
import com.nihongo.api.modules.auth.dto.RegisterRequest;
import com.nihongo.api.modules.auth.entity.User;
import com.nihongo.api.modules.auth.repository.UserRepository;
import com.nihongo.api.modules.subscription.service.SubscriptionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AuthServiceLoginRoleTest {

    @Mock private UserRepository userRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private JwtTokenProvider jwtTokenProvider;
    @Mock private SubscriptionService subscriptionService;
    @Mock private JwtBlacklistService jwtBlacklistService;

    private AuthServiceImpl authService;

    @BeforeEach
    void setUp() {
        authService = new AuthServiceImpl(
                userRepository, passwordEncoder, jwtTokenProvider, subscriptionService, jwtBlacklistService
        );
    }

    private User makeUser(Long id, String email, User.Role role) {
        User u = User.builder()
                .email(email)
                .password("encoded")
                .fullName("Test User")
                .role(role)
                .isActive(true)
                .build();
        u.setId(id);
        return u;
    }

    @Test
    void teacherCannotLoginThroughStudentPortal() {
        User teacher = makeUser(1L, "teacher@test.local", User.Role.TEACHER);
        when(userRepository.findByEmail("teacher@test.local")).thenReturn(Optional.of(teacher));
        when(passwordEncoder.matches("secret", "encoded")).thenReturn(true);

        LoginRequest req = new LoginRequest();
        req.setEmail("teacher@test.local");
        req.setPassword("secret");
        req.setExpectedRole("STUDENT");

        BusinessException ex = assertThrows(BusinessException.class, () -> authService.login(req));
        assertEquals("Tài khoản không hợp lệ", ex.getMessage());
        verify(jwtTokenProvider, never()).generateToken(any(), any(), any());
    }

    @Test
    void studentCannotLoginThroughTeacherPortal() {
        User student = makeUser(2L, "student@test.local", User.Role.STUDENT);
        when(userRepository.findByEmail("student@test.local")).thenReturn(Optional.of(student));
        when(passwordEncoder.matches("secret", "encoded")).thenReturn(true);

        LoginRequest req = new LoginRequest();
        req.setEmail("student@test.local");
        req.setPassword("secret");
        req.setExpectedRole("TEACHER");

        BusinessException ex = assertThrows(BusinessException.class, () -> authService.login(req));
        assertEquals("Tài khoản không hợp lệ", ex.getMessage());
        verify(jwtTokenProvider, never()).generateToken(any(), any(), any());
    }

    @Test
    void adminCanLoginThroughStudentPortalAutomatically() {
        User admin = makeUser(3L, "admin@test.local", User.Role.ADMIN);
        when(userRepository.findByEmail("admin@test.local")).thenReturn(Optional.of(admin));
        when(passwordEncoder.matches("secret", "encoded")).thenReturn(true);
        when(jwtTokenProvider.generateToken(3L, "admin@test.local", "ADMIN")).thenReturn("jwt-admin");

        LoginRequest req = new LoginRequest();
        req.setEmail("admin@test.local");
        req.setPassword("secret");
        req.setExpectedRole("STUDENT");

        AuthResponse res = authService.login(req);
        assertEquals("jwt-admin", res.getAccessToken());
        assertEquals("ADMIN", res.getUser().getRole());
    }

    @Test
    void wrongPasswordNeverRevealsPortalMismatch() {
        User teacher = makeUser(1L, "teacher@test.local", User.Role.TEACHER);
        when(userRepository.findByEmail("teacher@test.local")).thenReturn(Optional.of(teacher));
        when(passwordEncoder.matches("wrong", "encoded")).thenReturn(false);

        LoginRequest req = new LoginRequest();
        req.setEmail("teacher@test.local");
        req.setPassword("wrong");
        req.setExpectedRole("STUDENT");

        BusinessException ex = assertThrows(BusinessException.class, () -> authService.login(req));
        assertEquals("Email hoặc mật khẩu không đúng", ex.getMessage());
    }

    @Test
    void registerAsTeacherAssignsTeacherRoleAndSkipsOnboarding() {
        when(userRepository.existsByEmail("tuan123@gmail.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User saved = inv.getArgument(0);
            saved.setId(59L);
            return saved;
        });
        when(jwtTokenProvider.generateToken(59L, "tuan123@gmail.com", "TEACHER")).thenReturn("jwt-teacher");

        RegisterRequest req = new RegisterRequest();
        req.setFullName("Thầy Tuấn");
        req.setEmail("tuan123@gmail.com");
        req.setPassword("secret123");
        req.setRole("teacher");
        req.setJlptLevel("N1");

        AuthResponse res = authService.register(req);
        assertEquals("TEACHER", res.getUser().getRole());
        assertEquals("N1", res.getUser().getJlptLevel());
        assertEquals(Boolean.TRUE, res.getUser().getOnboardingCompleted());
    }

    @Test
    void registerAsStudentKeepsStudentRoleAndRequiresOnboarding() {
        when(userRepository.existsByEmail("hocvien@gmail.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User saved = inv.getArgument(0);
            saved.setId(60L);
            return saved;
        });
        when(jwtTokenProvider.generateToken(60L, "hocvien@gmail.com", "STUDENT")).thenReturn("jwt-student");

        RegisterRequest req = new RegisterRequest();
        req.setFullName("Học Viên");
        req.setEmail("hocvien@gmail.com");
        req.setPassword("secret123");
        req.setRole("student");

        AuthResponse res = authService.register(req);
        assertEquals("STUDENT", res.getUser().getRole());
        assertEquals("STARTER", res.getUser().getJlptLevel());
        assertEquals(Boolean.FALSE, res.getUser().getOnboardingCompleted());
    }

    @Test
    void registerCannotSelfAssignAdminRole() {
        when(userRepository.existsByEmail("admin_fake@gmail.com")).thenReturn(false);
        when(passwordEncoder.encode("secret123")).thenReturn("encoded");
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User saved = inv.getArgument(0);
            saved.setId(61L);
            return saved;
        });
        when(jwtTokenProvider.generateToken(61L, "admin_fake@gmail.com", "STUDENT")).thenReturn("jwt-student");

        RegisterRequest req = new RegisterRequest();
        req.setFullName("Hacker");
        req.setEmail("admin_fake@gmail.com");
        req.setPassword("secret123");
        req.setRole("ADMIN");

        AuthResponse res = authService.register(req);
        assertEquals("STUDENT", res.getUser().getRole());
    }
}
