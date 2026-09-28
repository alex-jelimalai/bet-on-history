package com.betonhistory.account;

public record UserAccount(long id, String email, String name, String passwordHash, String favCompetition,
                          String favTeam, boolean demo) {}
