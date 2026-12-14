package com.civisense.backend.seeder;

import com.civisense.backend.entity.Complaint;
import com.civisense.backend.entity.enums.ComplaintCategory;
import com.civisense.backend.entity.enums.ComplaintStatus;
import com.civisense.backend.entity.enums.PriorityLabel;
import com.civisense.backend.repository.ComplaintRepository;
import com.civisense.backend.entity.Ward;
import com.civisense.backend.repository.WardRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import com.civisense.backend.repository.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;

@Slf4j
@Component
@Profile("dev")
@RequiredArgsConstructor
public class DataSeeder implements CommandLineRunner {

    private final WardRepository wardRepository;
    private final UserRepository userRepository;
    private final ComplaintRepository complaintRepository;
    private final PasswordEncoder passwordEncoder;
    private final com.civisense.backend.repository.CrewRepository crewRepository;

    @Override
    @Transactional
    public void run(String... args) {
        log.info("Running DataSeeder for dev profile...");
        seedWards();
        seedUsers();
        seedComplaints();
        seedCrewsAndBudgets();
    }

    private void seedWards() {
        if (wardRepository.count() > 0) {
            log.info("Wards already seeded. Skipping.");
            return;
        }

        log.info("Seeding Chennai wards...");
        List<Ward> wards = List.of(
                Ward.builder()
                        .name("Anna Nagar")
                        .city("Chennai")
                        .populationDensity(15000.0)
                        .vulnerabilityScore(0.3)
                        .schoolCount(45)
                        .hospitalCount(12)
                        .build(),
                Ward.builder()
                        .name("T Nagar")
                        .city("Chennai")
                        .populationDensity(22000.0)
                        .vulnerabilityScore(0.4)
                        .schoolCount(30)
                        .hospitalCount(18)
                        .build(),
                Ward.builder()
                        .name("Velachery")
                        .city("Chennai")
                        .populationDensity(18000.0)
                        .vulnerabilityScore(0.6) // prone to flooding
                        .schoolCount(25)
                        .hospitalCount(8)
                        .build(),
                Ward.builder()
                        .name("Adyar")
                        .city("Chennai")
                        .populationDensity(12000.0)
                        .vulnerabilityScore(0.2)
                        .schoolCount(35)
                        .hospitalCount(15)
                        .build(),
                Ward.builder()
                        .name("Guindy")
                        .city("Chennai")
                        .populationDensity(10000.0)
                        .vulnerabilityScore(0.3)
                        .schoolCount(20)
                        .hospitalCount(10)
                        .build()
        );

        wardRepository.saveAll(wards);
        log.info("Successfully seeded {} wards.", wards.size());
    }

    private void seedUsers() {
        if (userRepository.count() > 0) {
            log.info("Users already seeded. Skipping.");
            return;
        }

        log.info("Seeding default Admin and Officer accounts...");

        com.civisense.backend.entity.User admin = com.civisense.backend.entity.User.builder()
                .email("admin@civisense.com")
                .passwordHash(passwordEncoder.encode("admin123"))
                .fullName("System Admin")
                .role(com.civisense.backend.entity.enums.Role.ADMIN)
                .build();

        Ward annaNagar = wardRepository.findAll().stream()
                .filter(w -> w.getName().equals("Anna Nagar"))
                .findFirst().orElse(null);

        com.civisense.backend.entity.User officer = com.civisense.backend.entity.User.builder()
                .email("officer@civisense.com")
                .passwordHash(passwordEncoder.encode("officer123"))
                .fullName("Ward Officer")
                .role(com.civisense.backend.entity.enums.Role.OFFICER)
                .ward(annaNagar)
                .build();

        com.civisense.backend.entity.User citizen = com.civisense.backend.entity.User.builder()
                .email("citizen@civisense.com")
                .passwordHash(passwordEncoder.encode("citizen123"))
                .fullName("Demo Citizen")
                .role(com.civisense.backend.entity.enums.Role.CITIZEN)
                .ward(annaNagar)
                .build();

        userRepository.saveAll(List.of(admin, officer, citizen));
        log.info("Successfully seeded admin, officer, and citizen.");
    }
    
    private void seedComplaints() {
        
        log.info("Seeding initial complaints...");
        com.civisense.backend.entity.User citizen = userRepository.findByEmail("citizen@civisense.com").orElse(null);
        Ward annaNagar = wardRepository.findAll().stream()
                .filter(w -> w.getName().equals("Anna Nagar"))
                .findFirst().orElse(null);
                
        if (citizen == null || annaNagar == null) return;

        List<Complaint> complaints = List.of(
                Complaint.builder()
                        .citizen(citizen)
                        .ward(annaNagar)
                        .category(ComplaintCategory.POTHOLE)
                        .description("Huge pothole near the main signal, causing traffic blocks.")
                        .latitude(13.0850)
                        .longitude(80.2100)
                        .status(ComplaintStatus.UNDER_REVIEW)
                        .impactScore(85.0)
                        .priorityLabel(PriorityLabel.HIGH)
                        .build(),
                Complaint.builder()
                        .citizen(citizen)
                        .ward(annaNagar)
                        .category(ComplaintCategory.GARBAGE)
                        .description("Garbage not collected for 3 days, very bad smell.")
                        .latitude(13.0860)
                        .longitude(80.2110)
                        .status(ComplaintStatus.SUBMITTED)
                        .impactScore(20.0)
                        .priorityLabel(PriorityLabel.MEDIUM)
                        .build(),
                Complaint.builder()
                        .citizen(citizen)
                        .ward(annaNagar)
                        .category(ComplaintCategory.STREETLIGHT)
                        .description("Street lights are flickering, causing visibility issues.")
                        .latitude(13.0840)
                        .longitude(80.2120)
                        .status(ComplaintStatus.SCHEDULED)
                        .impactScore(10.0)
                        .priorityLabel(PriorityLabel.LOW)
                        .build()
        );
        
        complaintRepository.saveAll(complaints);
        log.info("Successfully seeded complaints.");
    }

    /** Sample field crews for every ward, and a monthly work budget where none is set. Values are examples. */
    private void seedCrewsAndBudgets() {
        for (Ward ward : wardRepository.findAll()) {
            if (ward.getMonthlyBudget() == null) {
                // T Nagar gets a tighter budget so the demo shows budget-based deferral.
                ward.setMonthlyBudget("T Nagar".equals(ward.getName()) ? 30000.0 : 50000.0);
                wardRepository.save(ward);
            }
        }
        if (crewRepository.count() > 0) {
            log.info("Crews already seeded. Skipping.");
            return;
        }
        log.info("Seeding sample field crews...");
        for (Ward ward : wardRepository.findAll()) {
            crew(ward, "Roads Crew A", com.civisense.backend.entity.enums.CrewSpecialty.ROADS, 8);
            crew(ward, "Sanitation Crew", com.civisense.backend.entity.enums.CrewSpecialty.SANITATION, 6);
            crew(ward, "Water & Drainage Crew", com.civisense.backend.entity.enums.CrewSpecialty.WATER, 8);
            crew(ward, "Electrical Crew", com.civisense.backend.entity.enums.CrewSpecialty.ELECTRICAL, 4);
            if ("T Nagar".equals(ward.getName())) {
                crew(ward, "General Maintenance", com.civisense.backend.entity.enums.CrewSpecialty.GENERAL, 6);
            }
        }
    }

    private void crew(Ward ward, String name, com.civisense.backend.entity.enums.CrewSpecialty specialty, double hours) {
        crewRepository.save(com.civisense.backend.entity.Crew.builder()
                .ward(ward).name(name).specialty(specialty).hoursPerDay(hours).build());
    }
}
