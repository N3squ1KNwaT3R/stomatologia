package com.clinic.recp.doctor.repository;

import com.clinic.recp.doctor.entity.Doctor;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface DoctorRepository extends JpaRepository<Doctor, Long> {

    boolean existsByUserId(Long userId);

    @EntityGraph(attributePaths = "services")
    List<Doctor> findAllByOrderByIdAsc();

    Optional<Doctor> findByUserId(Long userId);

    @EntityGraph(attributePaths = "services")
    @Query("""
            select d from Doctor d
            where exists (select 1 from Doctor d2 join d2.services s where d2 = d and s.id = :serviceId)
            order by d.id
            """)
    List<Doctor> findAllByServiceId(@Param("serviceId") Long serviceId);

    @Override
    @EntityGraph(attributePaths = "services")
    Optional<Doctor> findById(Long id);
}
