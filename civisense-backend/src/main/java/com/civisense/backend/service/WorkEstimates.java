package com.civisense.backend.service;

import com.civisense.backend.entity.Complaint;
import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.PriorityLabel;

import java.util.EnumMap;
import java.util.Map;

/**
 * Standard job sizes, used when the AI gave no hour estimate (e.g. reports scored before this
 * feature existed). Cost = crew hours x labour rate + materials for that kind of job.
 */
public final class WorkEstimates {
    private WorkEstimates() {}

    /** Rupees per crew-hour (a crew of about three workers). */
    public static final double LABOUR_RATE = 600;

    private record Size(double low, double medium, double high) {
        double pick(PriorityLabel p) {
            if (p == PriorityLabel.HIGH) return high;
            if (p == PriorityLabel.LOW) return low;
            return medium;
        }
    }

    private static final Map<ComplaintCategory, Size> HOURS = new EnumMap<>(Map.of(
            ComplaintCategory.POTHOLE, new Size(2, 3, 4),
            ComplaintCategory.GARBAGE, new Size(1, 1.5, 2),
            ComplaintCategory.WATER_LEAKAGE, new Size(2, 3, 5),
            ComplaintCategory.STREETLIGHT, new Size(1, 1.5, 2),
            ComplaintCategory.OTHER, new Size(1.5, 2, 3)
    ));

    private static final Map<ComplaintCategory, Size> MATERIALS = new EnumMap<>(Map.of(
            ComplaintCategory.POTHOLE, new Size(1500, 2500, 4000),
            ComplaintCategory.GARBAGE, new Size(200, 300, 500),
            ComplaintCategory.WATER_LEAKAGE, new Size(1000, 2000, 3500),
            ComplaintCategory.STREETLIGHT, new Size(800, 1200, 1800),
            ComplaintCategory.OTHER, new Size(500, 800, 1200)
    ));

    public static boolean usesAi(Complaint c) {
        return c.getAiEstimatedHours() != null && c.getAiEstimatedHours() > 0;
    }

    public static double hours(Complaint c) {
        if (usesAi(c)) return c.getAiEstimatedHours();
        return HOURS.get(category(c)).pick(c.getPriorityLabel());
    }

    public static String hoursSource(Complaint c) {
        return usesAi(c) ? "AI estimate" : "standard estimate";
    }

    public static double cost(Complaint c, double hours) {
        return Math.round(hours * LABOUR_RATE + MATERIALS.get(category(c)).pick(c.getPriorityLabel()));
    }

    private static ComplaintCategory category(Complaint c) {
        return c.getCategory() != null ? c.getCategory() : ComplaintCategory.OTHER;
    }
}
