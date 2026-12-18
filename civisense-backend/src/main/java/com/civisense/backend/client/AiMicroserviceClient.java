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

    /**
     * Wraps the AI answer with whether it came from the fallback path, so callers can
     * distinguish a real NEEDS_REVIEW verdict from "the service was unreachable"
     * and retry the latter later.
     */
    public record ScoreResult(AiScoreResponse response, boolean fallback) {
        static ScoreResult success(AiScoreResponse response) {
            return new ScoreResult(response, false);
        }

        static ScoreResult fallback(AiScoreResponse response) {
            return new ScoreResult(response, true);
        }
    }

    public ScoreResult scoreAndExplain(AiScoreRequest request) {
        try {
            AiScoreResponse response = aiWebClient.post()
                    .uri("/score-and-explain")
                    .bodyValue(request)
                    .retrieve()
                    .bodyToMono(AiScoreResponse.class)
                    .block(); // Synchronous call relative to this thread. Will be wrapped in @Async elsewhere.
            return ScoreResult.success(response);
        } catch (WebClientResponseException e) {
            logger.error("AI Service returned an error response: {} {}", e.getStatusCode(), e.getResponseBodyAsString());
            return ScoreResult.fallback(getFallbackResponse("AI Service returned HTTP " + e.getStatusCode()));
        } catch (Exception e) {
            logger.error("Failed to connect or time out while calling AI Service", e);
            return ScoreResult.fallback(getFallbackResponse("Connection failed or timed out: " + e.getMessage()));
        }
    }

    public boolean isHealthy() {
        try {
            String response = aiWebClient.get()
                    .uri("/health")
                    .retrieve()
                    .bodyToMono(String.class)
                    .block(java.time.Duration.ofSeconds(5));
            return response != null;
        } catch (Exception e) {
            logger.debug("AI health probe failed: {}", e.getMessage());
            return false;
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
                reason,
                null,
                null,
                null
        );
    }
}
