package com.dunkvibes.api.security;

/** The signed-in user, as every endpoint sees it (never the password). */
public record AuthUser(String id, String email, String role, String name) {}
