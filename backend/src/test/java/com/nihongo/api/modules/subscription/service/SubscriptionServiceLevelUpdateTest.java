package com.nihongo.api.modules.subscription.service;

import com.nihongo.api.modules.auth.entity.User;
import com.nihongo.api.modules.auth.repository.UserRepository;
import com.nihongo.api.modules.subscription.entity.Subscription;
import com.nihongo.api.modules.subscription.entity.SubscriptionPlan;
import com.nihongo.api.modules.subscription.repository.SubscriptionPlanRepository;
import com.nihongo.api.modules.subscription.repository.SubscriptionRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class SubscriptionServiceLevelUpdateTest {

    @Mock private SubscriptionPlanRepository planRepository;
    @Mock private SubscriptionRepository subscriptionRepository;
    @Mock private UserRepository userRepository;

    private SubscriptionService service;

    @BeforeEach
    void setUp() {
        service = new SubscriptionService(planRepository, subscriptionRepository, userRepository);
    }

    @Test
    void createSubscription_updatesStudentJlptLevelToPurchasedSingleLevel() {
        SubscriptionPlan n4Plan = SubscriptionPlan.builder()
                .name("Gói N4")
                .planType(SubscriptionPlan.PlanType.SINGLE_LEVEL)
                .jlptLevel(User.JlptLevel.N4)
                .price(199_000L)
                .currency("VND")
                .durationDays(365)
                .isActive(true)
                .build();
        n4Plan.setId(2L);

        User student = User.builder()
                .email("stu@test.local")
                .role(User.Role.STUDENT)
                .jlptLevel(User.JlptLevel.N3)
                .build();
        student.setId(62L);

        when(planRepository.findById(2L)).thenReturn(Optional.of(n4Plan));
        when(subscriptionRepository.hasActiveFullBundle(62L)).thenReturn(false);
        when(subscriptionRepository.hasActiveLevelSubscription(62L, User.JlptLevel.N4)).thenReturn(false);
        when(subscriptionRepository.save(any(Subscription.class))).thenAnswer(inv -> {
            Subscription s = inv.getArgument(0);
            s.setId(10L);
            return s;
        });
        when(userRepository.findById(62L)).thenReturn(Optional.of(student));

        service.createSubscription(62L, 2L, "WALLET", "REF-1", 199_000L);

        assertEquals(User.JlptLevel.N4, student.getJlptLevel());
        verify(userRepository).save(student);
    }
}
