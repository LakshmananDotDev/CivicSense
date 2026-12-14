package com.civisense.backend.service;

import com.civisense.backend.dto.ResourceDtos.*;
import com.civisense.backend.entity.*;
import com.civisense.backend.entity.enums.*;
import com.civisense.backend.repository.*;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Crew scheduling and budgets.
 *
 * The planner is deliberately rule-based (no LLM call): it must never double-book a crew or
 * exceed its hours, and must give the same plan every time. The AI contributes only the job size,
 * estimated once when the report is analysed.
 *
 * Rules, in order:
 *  1. Reports are taken in the dashboard's ranking order (danger, priority, overdue, score, age).
 *  2. Each goes to a crew of the matching specialty in its ward (General crew if there is none).
 *  3. It gets the earliest day in the planning window where that crew still has enough free hours;
 *     among crews free that day, the one with the most free hours.
 *  4. Non-urgent work that would exceed the ward's monthly budget goes to the backlog. Urgent work
 *     (high priority or immediate danger) is scheduled anyway and flagged as over budget.
 *  5. Anything that cannot be placed goes to the backlog with the reason.
 */
@Service
public class ResourceService {

    public static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");
    public static final int PLANNING_DAYS = 3;
    private static final Set<AssignmentStatus> ACTIVE = EnumSet.of(AssignmentStatus.PLANNED, AssignmentStatus.IN_PROGRESS);
    private static final Set<AssignmentStatus> USES_CAPACITY =
            EnumSet.of(AssignmentStatus.PLANNED, AssignmentStatus.IN_PROGRESS, AssignmentStatus.DONE);

    private final CrewRepository crewRepository;
    private final WorkAssignmentRepository assignmentRepository;
    private final ComplaintRepository complaintRepository;
    private final OfficerActionRepository officerActionRepository;
    private final WardRepository wardRepository;

    public ResourceService(CrewRepository crewRepository, WorkAssignmentRepository assignmentRepository,
                           ComplaintRepository complaintRepository, OfficerActionRepository officerActionRepository,
                           WardRepository wardRepository) {
        this.crewRepository = crewRepository;
        this.assignmentRepository = assignmentRepository;
        this.complaintRepository = complaintRepository;
        this.officerActionRepository = officerActionRepository;
        this.wardRepository = wardRepository;
    }

    // ------------------------------------------------------------------ scope

    private static boolean isAdmin(User u) {
        return u.getRole() == Role.ADMIN;
    }

    private static boolean inScope(User u, Ward ward) {
        return isAdmin(u) || (u.getWard() != null && ward != null && u.getWard().getId().equals(ward.getId()));
    }

    private List<Crew> crewsFor(User u) {
        return isAdmin(u) ? crewRepository.findAllByOrderByNameAsc()
                : crewRepository.findByWardIdOrderByNameAsc(u.getWard().getId());
    }

    private List<WorkAssignment> assignmentsFor(User u) {
        if (isAdmin(u)) return assignmentRepository.findAll();
        return assignmentRepository.findByCrewWardId(u.getWard().getId());
    }

    private List<Complaint> complaintsFor(User u) {
        return isAdmin(u) ? complaintRepository.findAll() : complaintRepository.findByWardId(u.getWard().getId());
    }

    private List<Ward> wardsFor(User u) {
        return isAdmin(u) ? wardRepository.findAll()
                : List.of(wardRepository.findById(u.getWard().getId()).orElseThrow());
    }

    static LocalDate today() {
        return LocalDate.now(ZONE);
    }

    static List<LocalDate> planningDays() {
        LocalDate t = today();
        List<LocalDate> days = new ArrayList<>();
        for (int i = 0; i < PLANNING_DAYS; i++) days.add(t.plusDays(i));
        return days;
    }

    // ------------------------------------------------------------------ overview

    @Transactional(readOnly = true)
    public Overview overview(User officer) {
        List<LocalDate> days = planningDays();
        List<Crew> crews = crewsFor(officer);
        List<WorkAssignment> all = assignmentsFor(officer);
        Map<UUID, Map<LocalDate, Double>> booked = bookedHours(all);
        Instant now = Instant.now();

        List<AssignmentView> visible = all.stream()
                .filter(a -> ACTIVE.contains(a.getStatus())
                        || (a.getStatus() == AssignmentStatus.DONE && !a.getWorkDate().isBefore(today())))
                .sorted(Comparator.comparing(WorkAssignment::getWorkDate)
                        .thenComparing(WorkAssignment::getComplaint, OfficerService.urgencyComparator(now)))
                .map(a -> toView(a, now))
                .toList();

        return new Overview(days, crewViews(crews, booked, Map.of(), days), visible,
                budget(officer, all, 0), candidates(officer, all, now).size());
    }

    // ------------------------------------------------------------------ planning

    @Transactional(readOnly = true)
    public Plan preview(User officer) {
        return plan(officer, Instant.now());
    }

    private Plan plan(User officer, Instant now) {
        List<LocalDate> days = planningDays();
        List<Crew> crews = crewsFor(officer).stream().filter(Crew::isActive).toList();
        List<WorkAssignment> all = assignmentsFor(officer);
        Map<UUID, Map<LocalDate, Double>> booked = bookedHours(all);
        Map<UUID, Map<LocalDate, Double>> proposedHours = new HashMap<>();

        Map<UUID, Double> budgetLeft = new HashMap<>();
        for (Ward w : wardsFor(officer)) {
            if (w.getMonthlyBudget() != null) {
                budgetLeft.put(w.getId(), w.getMonthlyBudget() - committedThisMonth(all, w.getId()));
            }
        }

        List<Proposal> proposals = new ArrayList<>();
        List<BacklogItem> backlog = new ArrayList<>();
        double proposedCost = 0;
        int order = 0;

        for (Complaint c : candidates(officer, all, now)) {
            order++;
            double hours = WorkEstimates.hours(c);
            double cost = WorkEstimates.cost(c, hours);
            boolean urgent = c.getPriorityLabel() == PriorityLabel.HIGH || Boolean.TRUE.equals(c.getImmediateDanger());

            if (c.getPriorityLabel() == null || c.getPriorityLabel() == PriorityLabel.NEEDS_REVIEW) {
                backlog.add(backlogItem(c, order, hours, cost,
                        "The AI could not decide the priority. Review it on the dashboard before scheduling."));
                continue;
            }

            CrewSpecialty wanted = CrewSpecialty.forComplaint(c.getCategory(), c.getDescription());
            List<Crew> matching = crews.stream()
                    .filter(cr -> cr.getWard().getId().equals(c.getWard().getId()) && cr.getSpecialty() == wanted)
                    .toList();
            String crewNote = "";
            if (matching.isEmpty() && wanted != CrewSpecialty.GENERAL) {
                matching = crews.stream()
                        .filter(cr -> cr.getWard().getId().equals(c.getWard().getId()) && cr.getSpecialty() == CrewSpecialty.GENERAL)
                        .toList();
                crewNote = " No " + label(wanted) + " crew in this ward, so a General crew takes it.";
            }
            if (matching.isEmpty()) {
                backlog.add(backlogItem(c, order, hours, cost,
                        "This ward has no " + label(wanted) + " or General crew. Add one in the admin panel."));
                continue;
            }

            Double left = budgetLeft.get(c.getWard().getId());
            boolean overBudget = left != null && cost > left;
            if (overBudget && !urgent) {
                backlog.add(backlogItem(c, order, hours, cost,
                        "Over budget: needs " + rupees(cost) + ", only " + rupees(Math.max(0, left))
                                + " left for " + monthName() + ". Deferred so urgent work stays funded."));
                continue;
            }

            // Earliest day with a crew that can fit the job; on that day, the crew with the most free time.
            Crew chosen = null;
            LocalDate chosenDay = null;
            double chosenFree = 0;
            for (LocalDate day : days) {
                for (Crew cr : matching) {
                    double free = cr.getHoursPerDay() - get(booked, cr.getId(), day) - get(proposedHours, cr.getId(), day);
                    if (free + 1e-9 >= hours && (chosen == null || free > chosenFree)) {
                        chosen = cr;
                        chosenFree = free;
                    }
                }
                if (chosen != null) {
                    chosenDay = day;
                    break;
                }
            }

            if (chosen == null) {
                double longestDay = matching.stream().mapToDouble(Crew::getHoursPerDay).max().orElse(0);
                String why = hours > longestDay
                        ? "The job needs " + fmtHours(hours) + ", longer than a full day for any " + label(matching.get(0).getSpecialty())
                          + " crew (" + fmtHours(longestDay) + "). Split it into visits and book them by hand."
                        : "Every " + label(matching.get(0).getSpecialty()) + " crew is fully booked for the next "
                          + PLANNING_DAYS + " days.";
                if (urgent) why += " This is urgent: the ward needs more crew time.";
                backlog.add(backlogItem(c, order, hours, cost, why));
                continue;
            }

            proposedHours.computeIfAbsent(chosen.getId(), k -> new HashMap<>()).merge(chosenDay, hours, Double::sum);
            if (left != null) budgetLeft.put(c.getWard().getId(), left - cost);
            proposedCost += cost;

            LocalDate dueDay = OfficerService.dueAt(c, now).atZone(ZONE).toLocalDate();
            boolean missesDeadline = chosenDay.isAfter(dueDay);
            StringBuilder reason = new StringBuilder()
                    .append('#').append(order).append(" in the queue: ").append(priorityText(c))
                    .append(", ").append(dueText(c, now)).append(". ")
                    .append(chosen.getName()).append(" has ").append(fmtHours(chosenFree)).append(" free ")
                    .append(dayText(chosenDay)).append("; the job needs ").append(fmtHours(hours))
                    .append(" (").append(WorkEstimates.hoursSource(c)).append(").")
                    .append(crewNote);
            if (dueDay.isBefore(today())) {
                reason.append(" Already past its response target, so it gets the earliest free slot.");
            } else if (missesDeadline) {
                reason.append(" Misses its response target: no crew time is free before then.");
            }
            if (overBudget) reason.append(" Over the monthly budget, scheduled anyway because it is urgent.");

            proposals.add(new Proposal(c.getId(), order, summary(c), c.getCategory(), c.getPriorityLabel(),
                    Boolean.TRUE.equals(c.getImmediateDanger()), chosen.getId(), chosen.getName(), chosenDay,
                    hours, cost, WorkEstimates.hoursSource(c), c.getAiResourcesNeeded(), reason.toString(),
                    missesDeadline, overBudget));
        }

        return new Plan(days, crewViews(crewsFor(officer), booked, proposedHours, days), proposals, backlog,
                budget(officer, all, proposedCost));
    }

    @Transactional
    public Overview confirm(User officer, ConfirmRequest request) {
        Instant now = Instant.now();
        Plan plan = plan(officer, now);
        Set<UUID> wanted = request == null || request.complaintIds() == null || request.complaintIds().isEmpty()
                ? null : new HashSet<>(request.complaintIds());

        for (Proposal p : plan.proposals()) {
            if (wanted != null && !wanted.contains(p.complaintId())) continue;
            Complaint c = complaintRepository.findById(p.complaintId()).orElseThrow();
            Crew crew = crewRepository.findById(p.crewId()).orElseThrow();

            assignmentRepository.save(WorkAssignment.builder()
                    .complaint(c).crew(crew).workDate(p.workDate())
                    .estimatedHours(p.hours()).estimatedCost(p.cost())
                    .status(AssignmentStatus.PLANNED).reason(p.reason()).assignedBy(officer)
                    .build());

            // Booking a report nobody had reviewed yet also accepts the AI's recommendation.
            if (c.getStatus() == ComplaintStatus.SUBMITTED) {
                logAction(officer, c, ActionType.ACCEPTED, "Accepted while scheduling crew work");
            }
            logAction(officer, c, ActionType.ALLOCATED,
                    crew.getName() + ", " + p.workDate() + ", " + fmtHours(p.hours()) + ", " + rupees(p.cost()));
            c.setStatus(ComplaintStatus.SCHEDULED);
            complaintRepository.save(c);
        }
        return overview(officer);
    }

    // ------------------------------------------------------------------ edits

    @Transactional
    public Overview update(User officer, UUID assignmentId, UpdateAssignmentRequest req) {
        WorkAssignment a = owned(officer, assignmentId);
        if (!ACTIVE.contains(a.getStatus())) {
            throw new IllegalArgumentException("Only planned or in-progress work can be moved.");
        }
        Crew crew = crewRepository.findById(req.crewId())
                .orElseThrow(() -> new NoSuchElementException("Crew not found"));
        if (!crew.getWard().getId().equals(a.getComplaint().getWard().getId())) {
            throw new IllegalArgumentException("That crew works in a different ward.");
        }
        if (req.workDate().isBefore(today())) {
            throw new IllegalArgumentException("Work can't be scheduled in the past.");
        }
        double booked = assignmentRepository.findByCrewWardId(crew.getWard().getId()).stream()
                .filter(x -> !x.getId().equals(a.getId()) && x.getCrew().getId().equals(crew.getId())
                        && x.getWorkDate().equals(req.workDate()) && USES_CAPACITY.contains(x.getStatus()))
                .mapToDouble(WorkAssignment::getEstimatedHours).sum();
        double free = crew.getHoursPerDay() - booked;
        if (req.estimatedHours() > free + 1e-9) {
            throw new IllegalArgumentException(crew.getName() + " has only " + fmtHours(Math.max(0, free))
                    + " free " + dayText(req.workDate()) + ".");
        }

        String before = a.getCrew().getName() + " " + a.getWorkDate() + " (" + fmtHours(a.getEstimatedHours()) + ")";
        a.setCrew(crew);
        a.setWorkDate(req.workDate());
        a.setEstimatedHours(req.estimatedHours());
        a.setEstimatedCost(WorkEstimates.cost(a.getComplaint(), req.estimatedHours()));
        a.setReason("Changed by an officer: was " + before + ", now " + crew.getName() + " " + dayText(req.workDate())
                + " (" + fmtHours(req.estimatedHours()) + "). Planner's original reason: " + originalReason(a.getReason()));
        assignmentRepository.save(a);
        logAction(officer, a.getComplaint(), ActionType.REASSIGNED,
                "Moved from " + before + " to " + crew.getName() + " " + req.workDate() + " (" + fmtHours(req.estimatedHours()) + ")");
        return overview(officer);
    }

    @Transactional
    public Overview setStatus(User officer, UUID assignmentId, AssignmentStatus status) {
        WorkAssignment a = owned(officer, assignmentId);
        if (a.getStatus() == AssignmentStatus.DONE || a.getStatus() == AssignmentStatus.CANCELLED) {
            throw new IllegalArgumentException("This work is already " + a.getStatus().name().toLowerCase() + ".");
        }
        if (status == AssignmentStatus.PLANNED) {
            throw new IllegalArgumentException("Work can only move forward to in progress, done or cancelled.");
        }
        a.setStatus(status);
        Complaint c = a.getComplaint();
        if (status == AssignmentStatus.DONE) {
            a.setCompletedAt(Instant.now());
            c.setStatus(ComplaintStatus.RESOLVED);
            complaintRepository.save(c);
            logAction(officer, c, ActionType.COMPLETED, a.getCrew().getName() + " finished the work");
        } else if (status == AssignmentStatus.CANCELLED) {
            // The report stays scheduled-for-work and shows up again in the planner.
            logAction(officer, c, ActionType.REASSIGNED, "Crew booking with " + a.getCrew().getName() + " cancelled");
        }
        assignmentRepository.save(a);
        return overview(officer);
    }

    // ------------------------------------------------------------------ complaint detail

    @Transactional(readOnly = true)
    public WorkInfo workInfo(Complaint c) {
        double hours = WorkEstimates.hours(c);
        AssignmentView view = assignmentRepository
                .findByComplaintIdOrderByCreatedAtDesc(c.getId()).stream()
                .filter(a -> a.getStatus() != AssignmentStatus.CANCELLED)
                .findFirst()
                .map(a -> toView(a, Instant.now()))
                .orElse(null);
        return new WorkInfo(c.getAiEstimatedHours(), c.getAiResourcesNeeded(), hours,
                WorkEstimates.cost(c, hours), WorkEstimates.hoursSource(c), view);
    }

    /** Date the crew is booked for, for the citizen's tracker; null when not booked. */
    @Transactional(readOnly = true)
    public LocalDate scheduledDate(UUID complaintId) {
        return assignmentRepository.findFirstByComplaintIdAndStatusInOrderByCreatedAtDesc(complaintId, ACTIVE)
                .map(WorkAssignment::getWorkDate).orElse(null);
    }

    // ------------------------------------------------------------------ admin

    @Transactional(readOnly = true)
    public List<CrewView> allCrews() {
        List<LocalDate> days = planningDays();
        return crewViews(crewRepository.findAllByOrderByNameAsc(), bookedHours(assignmentRepository.findAll()), Map.of(), days);
    }

    @Transactional
    public CrewView saveCrew(UUID id, CrewRequest req) {
        Ward ward = wardRepository.findById(req.wardId()).orElseThrow(() -> new NoSuchElementException("Ward not found"));
        Crew crew = id == null ? new Crew() : crewRepository.findById(id).orElseThrow(() -> new NoSuchElementException("Crew not found"));
        crew.setWard(ward);
        crew.setName(req.name().trim());
        crew.setSpecialty(req.specialty());
        crew.setHoursPerDay(req.hoursPerDay());
        crew.setActive(req.active() == null || req.active());
        crewRepository.save(crew);
        return crewViews(List.of(crew), bookedHours(assignmentRepository.findAll()), Map.of(), planningDays()).get(0);
    }

    @Transactional(readOnly = true)
    public List<WardBudgetView> wardBudgets() {
        List<WorkAssignment> all = assignmentRepository.findAll();
        return wardRepository.findAll().stream()
                .sorted(Comparator.comparing(Ward::getName))
                .map(w -> new WardBudgetView(w.getId(), w.getName(), w.getMonthlyBudget(), committedThisMonth(all, w.getId())))
                .toList();
    }

    @Transactional
    public WardBudgetView setBudget(UUID wardId, BudgetRequest req) {
        Ward w = wardRepository.findById(wardId).orElseThrow(() -> new NoSuchElementException("Ward not found"));
        w.setMonthlyBudget(req.monthlyBudget());
        wardRepository.save(w);
        return new WardBudgetView(w.getId(), w.getName(), w.getMonthlyBudget(),
                committedThisMonth(assignmentRepository.findAll(), w.getId()));
    }

    // ------------------------------------------------------------------ helpers

    /** Open reports with a decided or pending priority and no active crew booking, in ranking order. */
    private List<Complaint> candidates(User officer, List<WorkAssignment> all, Instant now) {
        Set<UUID> booked = all.stream().filter(a -> ACTIVE.contains(a.getStatus()))
                .map(a -> a.getComplaint().getId()).collect(Collectors.toSet());
        return complaintsFor(officer).stream()
                .filter(c -> c.getStatus() != ComplaintStatus.RESOLVED && c.getStatus() != ComplaintStatus.PENDING_AI_REVIEW)
                .filter(c -> !booked.contains(c.getId()))
                .sorted(OfficerService.urgencyComparator(now))
                .toList();
    }

    /** Keep only the planner's first reason when a booking is moved more than once. */
    private static String originalReason(String reason) {
        if (reason == null) return "none recorded.";
        int i = reason.indexOf("Planner's original reason: ");
        return i >= 0 ? reason.substring(i + "Planner's original reason: ".length()) : reason;
    }

    private WorkAssignment owned(User officer, UUID id) {
        WorkAssignment a = assignmentRepository.findById(id).orElseThrow(() -> new NoSuchElementException("Assignment not found"));
        if (!inScope(officer, a.getCrew().getWard())) {
            throw new AccessDeniedException("This work is not in your ward");
        }
        return a;
    }

    private void logAction(User officer, Complaint c, ActionType type, String note) {
        officerActionRepository.save(OfficerAction.builder()
                .officer(officer).complaint(c).action(type).overrideReason(note).build());
    }

    private static Map<UUID, Map<LocalDate, Double>> bookedHours(List<WorkAssignment> all) {
        Map<UUID, Map<LocalDate, Double>> m = new HashMap<>();
        for (WorkAssignment a : all) {
            if (!USES_CAPACITY.contains(a.getStatus())) continue;
            m.computeIfAbsent(a.getCrew().getId(), k -> new HashMap<>()).merge(a.getWorkDate(), a.getEstimatedHours(), Double::sum);
        }
        return m;
    }

    private static double get(Map<UUID, Map<LocalDate, Double>> m, UUID crew, LocalDate day) {
        return m.getOrDefault(crew, Map.of()).getOrDefault(day, 0.0);
    }

    private static List<CrewView> crewViews(List<Crew> crews, Map<UUID, Map<LocalDate, Double>> booked,
                                            Map<UUID, Map<LocalDate, Double>> proposed, List<LocalDate> days) {
        return crews.stream().map(cr -> new CrewView(cr.getId(), cr.getName(), cr.getSpecialty(), cr.getHoursPerDay(),
                cr.isActive(), cr.getWard().getId(), cr.getWard().getName(),
                days.stream().map(d -> new CrewDay(d, get(booked, cr.getId(), d), get(proposed, cr.getId(), d))).toList()
        )).toList();
    }

    private static double committedThisMonth(List<WorkAssignment> all, UUID wardId) {
        YearMonth month = YearMonth.from(today());
        return all.stream()
                .filter(a -> a.getStatus() != AssignmentStatus.CANCELLED)
                .filter(a -> a.getCrew().getWard().getId().equals(wardId))
                .filter(a -> YearMonth.from(a.getWorkDate()).equals(month))
                .mapToDouble(WorkAssignment::getEstimatedCost).sum();
    }

    private Budget budget(User officer, List<WorkAssignment> all, double proposed) {
        List<Ward> wards = wardsFor(officer);
        boolean anyLimit = wards.stream().anyMatch(w -> w.getMonthlyBudget() != null);
        Double monthly = anyLimit ? wards.stream().mapToDouble(w -> w.getMonthlyBudget() == null ? 0 : w.getMonthlyBudget()).sum() : null;
        double committed = wards.stream().mapToDouble(w -> committedThisMonth(all, w.getId())).sum();
        return new Budget(monthName() + " " + today().getYear(), monthly, committed, proposed);
    }

    private static AssignmentView toView(WorkAssignment a, Instant now) {
        Complaint c = a.getComplaint();
        Instant due = OfficerService.dueAt(c, now);
        boolean late = ACTIVE.contains(a.getStatus()) && a.getWorkDate().isBefore(today());
        return new AssignmentView(a.getId(), c.getId(), summary(c), c.getCategory(), c.getPriorityLabel(),
                Boolean.TRUE.equals(c.getImmediateDanger()), a.getCrew().getId(), a.getCrew().getName(),
                a.getWorkDate(), a.getEstimatedHours(), a.getEstimatedCost(), a.getStatus(), a.getReason(), due, late);
    }

    private static BacklogItem backlogItem(Complaint c, int order, double hours, double cost, String reason) {
        return new BacklogItem(c.getId(), order, summary(c), c.getCategory(), c.getPriorityLabel(),
                Boolean.TRUE.equals(c.getImmediateDanger()), hours, cost, reason);
    }

    private static String summary(Complaint c) {
        String d = c.getDescription() == null ? "" : c.getDescription().trim();
        return d.length() > 90 ? d.substring(0, 87) + "..." : d;
    }

    private static String priorityText(Complaint c) {
        String p = switch (c.getPriorityLabel()) {
            case HIGH -> "high priority";
            case MEDIUM -> "medium priority";
            case LOW -> "low priority";
            case NEEDS_REVIEW -> "needs review";
        };
        return Boolean.TRUE.equals(c.getImmediateDanger()) ? "immediate danger, " + p : p;
    }

    private static String dueText(Complaint c, Instant now) {
        Duration d = Duration.between(now, OfficerService.dueAt(c, now));
        long h = Math.abs(d.toHours());
        String span = h < 48 ? h + " h" : (h / 24) + " days";
        return d.isNegative() ? "overdue by " + span : "due in " + span;
    }

    private static String dayText(LocalDate d) {
        LocalDate t = today();
        if (d.equals(t)) return "today";
        if (d.equals(t.plusDays(1))) return "tomorrow";
        return "on " + d.format(DateTimeFormatter.ofPattern("EEE d MMM", Locale.ENGLISH));
    }

    private static String monthName() {
        return today().getMonth().getDisplayName(TextStyle.FULL, Locale.ENGLISH);
    }

    private static String label(CrewSpecialty s) {
        return switch (s) {
            case ROADS -> "Roads";
            case SANITATION -> "Sanitation";
            case WATER -> "Water";
            case ELECTRICAL -> "Electrical";
            case GENERAL -> "General";
        };
    }

    static String fmtHours(double h) {
        return (h == Math.floor(h) ? String.valueOf((long) h) : String.valueOf(h)) + " h";
    }

    static String rupees(double amount) {
        return "₹" + String.format(Locale.forLanguageTag("en-IN"), "%,d", Math.round(amount));
    }
}
