package com.civisense.backend.service;

import com.civisense.backend.dto.AuthRequest;
import com.civisense.backend.dto.AuthResponse;
import com.civisense.backend.dto.RegisterRequest;
import com.civisense.backend.entity.User;
import com.civisense.backend.entity.Ward;
import com.civisense.backend.entity.enums.Role;
import com.civisense.backend.repository.UserRepository;
import com.civisense.backend.repository.WardRepository;
import com.civisense.backend.security.CustomUserDetails;
import com.civisense.backend.security.JwtUtil;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final WardRepository wardRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtUtil jwtUtil;
    private final AuthenticationManager authenticationManager;

    public AuthService(UserRepository userRepository,
                       WardRepository wardRepository,
                       PasswordEncoder passwordEncoder,
                       JwtUtil jwtUtil,
                       AuthenticationManager authenticationManager) {
        this.userRepository = userRepository;
        this.wardRepository = wardRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtUtil = jwtUtil;
        this.authenticationManager = authenticationManager;
    }

    @Transactional
    public void register(RegisterRequest request) {
        if (userRepository.findByEmail(request.email()).isPresent()) {
            throw new IllegalArgumentException("Email already in use");
        }

        User user = User.builder()
                .email(request.email())
                .passwordHash(passwordEncoder.encode(request.password()))
                .role(Role.CITIZEN)
                .fullName(request.email().split("@")[0]) // Default name from email
                .build();

        userRepository.save(user);
    }

    @Transactional(readOnly = true)
    public AuthResponse login(AuthRequest request) {
        Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.email(), request.password())
        );

        CustomUserDetails userDetails = (CustomUserDetails) authentication.getPrincipal();
        User user = userDetails.getUser();
        
        String token = jwtUtil.generateToken(
                userDetails,
                user.getRole().name(),
                user.getWard() != null ? user.getWard().getId() : null
        );

        return new AuthResponse(token);
    }
}
