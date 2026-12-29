package com.dunkvibes.api.domain;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, String> {
  Optional<User> findByEmail(String email);
  Optional<User> findByPhone(String phone);
  boolean existsByPhoneAndIdNot(String phone, String id);
  List<User> findAllByOrderByCreatedAtDesc();
  List<User> findByRoleOrderByCreatedAtDesc(String role);
  long countByRole(String role);
}
