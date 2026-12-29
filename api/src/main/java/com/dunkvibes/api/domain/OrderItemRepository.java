package com.dunkvibes.api.domain;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

public interface OrderItemRepository extends JpaRepository<OrderItem, String> {
  List<OrderItem> findByOrderId(String orderId);
  List<OrderItem> findByOrderIdIn(Collection<String> orderIds);
}
