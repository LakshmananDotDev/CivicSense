package com.civisense.backend.dto;

import com.civisense.backend.entity.enums.AssignmentStatus;
import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.CrewSpecialty;
import com.civisense.backend.entity.enums.PriorityLabel;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Request and response shapes for crews, work assignments, budgets and the allocation planner. */
public final class ResourceDtos {
    private ResourceDtos() {}

    public record CrewDay(LocalDate date, double bookedHours, double proposedHours) {}

    public record CrewView(UUID id, String name, CrewSpecialty specialty, double hoursPerDay, boolean active,
                           UUID wardId, String wardName, List<CrewDay> days) {}

    public record AssignmentView(UUID id, UUID complaintId, String summary, ComplaintCategory category,
                                 PriorityLabel priority, boolean immediateDanger, UUID crewId, String crewName,
                                 LocalDate workDate, double estimatedHours, double estimatedCost,
                                 AssignmentStatus status, String reason, Instant dueAt, boolean late) {}

    public record Budget(String month, Double monthly, double committed, double proposed) {}

    public record Overview(List<LocalDate> days, List<CrewView> crews, List<AssignmentView> assignments,
                           Budget budget, int unallocatedCount) {}

    public record Proposal(UUID complaintId, int order, String summary, ComplaintCategory category,
                           PriorityLabel priority, boolean immediateDanger, UUID crewId, String crewName,
                           LocalDate workDate, double hours, double cost, String hoursSource,
                           String resourcesNeeded, String reason, boolean missesDeadline, boolean overBudget) {}

    public record BacklogItem(UUID complaintId, int order, String summary, ComplaintCategory category,
                              PriorityLabel priority, boolean immediateDanger, double hours, double cost,
                              String reason) {}

    public record Plan(List<LocalDate> days, List<CrewView> crews, List<Proposal> proposals,
                       List<BacklogItem> backlog, Budget budget) {}

    /** Complaint ids from the preview to book. Empty or null books the whole preview. */
    public record ConfirmRequest(List<UUID> complaintIds) {}

    public record UpdateAssignmentRequest(
            @NotNull UUID crewId,
            @NotNull LocalDate workDate,
            @NotNull @DecimalMin("0.5") @DecimalMax("8") Double estimatedHours) {}

    public record StatusRequest(@NotNull AssignmentStatus status) {}

    /** Work info shown on a complaint's detail page. */
    public record WorkInfo(Double aiEstimatedHours, String resourcesNeeded, double estimatedHours,
                           double estimatedCost, String hoursSource, AssignmentView assignment) {}

    // ---- admin ----
    public record CrewRequest(
            @NotNull UUID wardId,
            @NotBlank String name,
            @NotNull CrewSpecialty specialty,
            @NotNull @DecimalMin("1") @DecimalMax("16") Double hoursPerDay,
            Boolean active) {}

    public record WardBudgetView(UUID wardId, String wardName, Double monthlyBudget, double committed) {}

    public record BudgetRequest(@DecimalMin("0") Double monthlyBudget) {}
}
