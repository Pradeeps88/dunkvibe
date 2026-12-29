package com.dunkvibes.api.common;

import org.springframework.stereotype.Service;

import com.dunkvibes.api.domain.AuditLog;
import com.dunkvibes.api.domain.AuditLogRepository;

/** Records who changed what in the admin, for the audit page. */
@Service
public class Audit {
  private final AuditLogRepository logs;
  public Audit(AuditLogRepository logs) { this.logs = logs; }

  public void log(String userId, String action, String entity, String entityId) {
    AuditLog a = new AuditLog();
    a.setUserId(userId); a.setAction(action); a.setEntity(entity); a.setEntityId(entityId);
    logs.save(a);
  }
}
