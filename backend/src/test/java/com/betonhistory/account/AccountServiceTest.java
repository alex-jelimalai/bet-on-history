package com.betonhistory.account;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class AccountServiceTest {

  @Test
  void anEmailNeedsAPlainDomain() {
    assertThat(AccountService.validEmail("mary.jones@example.com")).isTrue();
    assertThat(AccountService.validEmail("mary+trial@mail.example.co.uk")).isTrue();
    assertThat(AccountService.validEmail(" Mary@Example.COM ")).isTrue();
    /* A "+" that slipped after the "@": the payment provider refuses it, so registration must. */
    assertThat(AccountService.validEmail("mary@+1gmail.com")).isFalse();
    assertThat(AccountService.validEmail("mary@gmail_com.x")).isFalse();
    assertThat(AccountService.validEmail("mary@-gmail.com")).isFalse();
    assertThat(AccountService.validEmail("mary@gmail")).isFalse();
    assertThat(AccountService.validEmail("mary@gmail.c0m")).isFalse();
    assertThat(AccountService.validEmail("@gmail.com")).isFalse();
  }
}
