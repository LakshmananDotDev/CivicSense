package com.civisense.backend;

import com.civisense.backend.dto.RegisterRequest;
import com.civisense.backend.entity.User;
import com.civisense.backend.repository.UserRepository;
import com.civisense.backend.service.AuthService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("dev")
@Transactional
public class AuthIntegrationTest {

    @Autowired
    private AuthService authService;

    @Autowired
    private UserRepository userRepository;

    @Test
    public void testSuccessfulRegistration() {
        // Given
        RegisterRequest request = new RegisterRequest("testcitizen@example.com", "password123");

        // When
        authService.register(request);

        // Then
        User savedUser = userRepository.findByEmail("testcitizen@example.com").orElse(null);
        assertNotNull(savedUser, "User should be saved in the database");
        assertEquals("testcitizen@example.com", savedUser.getEmail());
        assertEquals("CITIZEN", savedUser.getRole().name());
        assertEquals("testcitizen", savedUser.getFullName(), "Default full name should be derived from email");
        assertNull(savedUser.getWard(), "Citizen should not have a ward assigned on registration");
    }
}
