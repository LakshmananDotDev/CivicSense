package com.civisense.backend.client;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;

@Component
public class AiHealthCheckRunner implements ApplicationRunner {

    private static final Logger logger = LoggerFactory.getLogger(AiHealthCheckRunner.class);
    private final WebClient aiWebClient;

    public AiHealthCheckRunner(WebClient aiWebClient) {
        this.aiWebClient = aiWebClient;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            logger.info("Performing startup health check on AI Microservice...");
            String response = aiWebClient.get()
                    .uri("/health")
                    .retrieve()
                    .bodyToMono(String.class)
                    .block();
            logger.info("AI Microservice is UP: {}", response);
        } catch (Exception e) {
            logger.warn("==========================================================");
            logger.warn("WARNING: AI Microservice is UNREACHABLE at startup!");
            logger.warn("Ensure the FastAPI service is running on port 8001.");
            logger.warn("Complaints will fallback to NEEDS_REVIEW status.");
            logger.warn("Error details: {}", e.getMessage());
            logger.warn("==========================================================");
        }
    }
}
