package com.civisense.backend.entity.enums;

/** What kind of work a field crew does. Each complaint category maps to one specialty. */
public enum CrewSpecialty {
    ROADS,
    SANITATION,
    WATER,
    ELECTRICAL,
    GENERAL;

    /**
     * Crew for a report. "Other" reports are matched on clear words in the description
     * (a snapped wire needs electricians, not a general crew); everything else by category.
     */
    public static CrewSpecialty forComplaint(ComplaintCategory category, String description) {
        if (category != ComplaintCategory.OTHER || description == null) return forCategory(category);
        String d = description.toLowerCase(java.util.Locale.ROOT);
        if (has(d, "wire|wires|electric[a-z]*|transformer|current|shock|power line|cable")) return ELECTRICAL;
        // Fallen or hanging trees are general maintenance, even when the text mentions a road.
        if (has(d, "tree|trees|branch|branches")) return GENERAL;
        if (has(d, "drain[a-z]*|sewage|sewer|manhole|overflow[a-z]*|flood[a-z]*|stagnant")) return WATER;
        if (has(d, "road|pavement|footpath|speed breaker|asphalt") && has(d, "crack[a-z]*|broken|damaged|caved|sunk")) return ROADS;
        if (has(d, "garbage|waste|trash|dump[a-z]*|debris|carcass")) return SANITATION;
        return GENERAL;
    }

    private static boolean has(String text, String words) {
        return java.util.regex.Pattern.compile("(?<![a-z])(" + words + ")(?![a-z])").matcher(text).find();
    }

    public static CrewSpecialty forCategory(ComplaintCategory category) {
        if (category == null) return GENERAL;
        return switch (category) {
            case POTHOLE -> ROADS;
            case GARBAGE -> SANITATION;
            case WATER_LEAKAGE -> WATER;
            case STREETLIGHT -> ELECTRICAL;
            case OTHER -> GENERAL;
        };
    }
}
