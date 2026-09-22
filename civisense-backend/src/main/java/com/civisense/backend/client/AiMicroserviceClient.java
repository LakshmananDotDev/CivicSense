package com.civisense.backend.client;

import com.civisense.backend.dto.AiScoreRequest;
import com.civisense.backend.dto.AiScoreResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Mono;

@Service
public class AiMicroserviceClient {

    private static final Logger logger = LoggerFactory.getLogger(AiMicroserviceClient.class);
    private final WebClient aiWebClient;

    public AiMicroserviceClient(WebClient aiWebClient) {
        this.aiWebClient = aiWebClient;
    }

    public AiScoreResponse scoreAndExplain(AiScoreRequest request) {
        try {
            return aiWebClient.post()
                    .uri("/score-and-explain")
                    .bodyValue(request)
                    .retrieve()
                    .bodyToMono(AiScoreResponse.class)
                    .block(); // Synchronous call relative to this thread. Will be wrapped in @Async elsewhere.
        } catch (WebClientResponseException e) {
            logger.error("AI Service returned an error response: {} {}", e.getStatusCode(), e.getResponseBodyAsString());
            return getFallbackResponse("AI Service returned HTTP " + e.getStatusCode());
        } catch (Exception e) {
            logger.error("Failed to connect or time out while calling AI Service", e);
            return getFallbackResponse("Connection failed or timed out: " + e.getMessage());
        }
    }

    private AiScoreResponse getFallbackResponse(String reason) {
        return new AiScoreResponse(
                0.0,
                "NEEDS_REVIEW",
                java.util.List.of(),
                "Automated scoring failed due to network or service unavailability.",
                "Manual review required by officer.",
                java.util.List.of(),
                reason
        );
    }
}
