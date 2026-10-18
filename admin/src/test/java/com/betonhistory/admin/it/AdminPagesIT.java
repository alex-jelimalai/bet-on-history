package com.betonhistory.admin.it;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.betonhistory.admin.feed.FeedProvider;
import com.betonhistory.admin.jobs.Job;
import com.betonhistory.admin.jobs.Jobs;
import com.betonhistory.admin.role.RoleCommand;
import com.betonhistory.admin.web.AdminSignIn;
import com.betonhistory.admin.web.AdminUser;
import com.betonhistory.auth.Passwords;
import com.betonhistory.data.load.DataVersion;
import com.betonhistory.data.load.MatchFile;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.OptionalLong;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The admin pages against a real PostgreSQL: who may sign in, and each action
 * running as a recorded job. The feed is a made-up provider served from
 * memory on a fixed day; clubs, scores and prices are invented.
 */
@SpringBootTest(properties = {"boh.feed.provider=test-pages", "boh.feed.leagues=EnglandPL"})
@AutoConfigureMockMvc
@Testcontainers
@Import(AdminPagesIT.Fixtures.class)
class AdminPagesIT {

  @Container
  @ServiceConnection
  static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18-alpine");

  static final String PASSWORD = "blue harbour lantern 7";

  @TestConfiguration(proxyBeanMethods = false)
  static class Fixtures {
    @Bean
    @Primary
    Clock fixedClock() { return Clock.fixed(Instant.parse("2030-10-09T08:00:00Z"), ZoneOffset.UTC); }

    @Bean
    FeedProvider testPages() {
      return new FeedProvider() {
        @Override public String id() { return "test-pages"; }
        @Override public Run open(int start) {
          return league -> MatchFile.of(new MatchFile.Name("test-pages " + league.code(), league.prefix(), start), league,
              List.of(MatchFile.game(Instant.parse("2030-09-21T14:00:00Z"), "Northfield", "Harbour City", 2, 0, null),
                  MatchFile.game(Instant.parse("2030-10-12T14:00:00Z"), "Kingsbridge", "Westmoor Rovers", null, null, null)));
        }
      };
    }
  }

  @Autowired MockMvc mvc;
  @Autowired JdbcClient jdbc;
  @Autowired Jobs jobs;
  @Autowired RoleCommand roles;

  long account(String email, boolean admin) {
    return jdbc.sql("INSERT INTO app_user (email, name, password_hash, admin) VALUES (:e, 'Tester', :h, :a) RETURNING id")
        .param("e", email).param("h", Passwords.encoder().encode(PASSWORD)).param("a", admin).query(Long.class).single();
  }

  static String email() { return "t-" + UUID.randomUUID() + "@example.com"; }

  /** A signed-in admin, without going through the form. */
  RequestPostProcessor admin() {
    long id = account(email(), true);
    var auth = UsernamePasswordAuthenticationToken.authenticated(new AdminUser(id, "a@example.com", "Admin"), null,
        List.of(new SimpleGrantedAuthority(AdminSignIn.ROLE)));
    return authentication(auth);
  }

  String signIn(String email, String password) throws Exception {
    return mvc.perform(post("/login").param("email", email).param("password", password).with(csrf()))
        .andReturn().getResponse().getRedirectedUrl();
  }

  long count(String sql) { return jdbc.sql(sql).query(Long.class).single(); }

  Job job(MvcResult r) {
    String to = r.getResponse().getRedirectedUrl();
    assertThat(to).startsWith("/jobs/");
    return jobs.byId(Long.parseLong(to.substring("/jobs/".length()))).orElseThrow();
  }

  @Test
  void theAccountsPageListsEveryAccountWithItsLastSignIn() throws Exception {
    String punter = email();
    long id = account(punter, false);
    jdbc.sql("UPDATE app_user SET last_login_at = '2030-10-08T19:30:00Z' WHERE id = :id").param("id", id).update();
    jdbc.sql("""
            INSERT INTO subscription (user_id, provider, provider_subscription_id, variant_id, plan, status, renews_at,
                                      provider_updated_at)
            VALUES (:id, 'lemonsqueezy', 'sub-1', 'v-1', 'MONTHLY', 'active', '2030-11-08T19:30:00Z', '2030-10-08T19:31:00Z')""")
        .param("id", id).update();
    String never = email();
    long neverId = account(never, false);
    jdbc.sql("UPDATE app_user SET signup_ref = 'hn' WHERE id = :id").param("id", neverId).update();

    String page = mvc.perform(get("/users").with(admin())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    assertThat(page).contains("Accounts").contains(punter).contains("08/10/2030").contains("MONTHLY (active)").contains(never);
    /* Sign-ups are counted per channel tag, with untagged ones in their own row. */
    assertThat(page).contains("Sign-ups by source").contains("<td>hn</td>").contains("<td>(no tag)</td>");
    /* The one that never signed in says so and sorts after the one that did. */
    assertThat(page).contains("never");
    assertThat(page.indexOf(punter)).isLessThan(page.indexOf(never));
    assertThat(mvc.perform(get("/users")).andReturn().getResponse().getRedirectedUrl()).endsWith("/login");
  }

  @Test
  void onlyAccountsWithTheAdminFlagCanSignInAndEveryFailureReadsTheSame() throws Exception {
    String admin = email();
    String punter = email();
    account(admin, true);
    account(punter, false);

    var login = mvc.perform(get("/login")).andReturn().getResponse();
    assertThat(login.getStatus()).isEqualTo(200);
    assertThat(login.getHeader("Content-Security-Policy")).contains("default-src 'none'").doesNotContain("unsafe-inline");
    assertThat(mvc.perform(get("/")).andReturn().getResponse().getRedirectedUrl()).endsWith("/login");
    assertThat(mvc.perform(post("/login").param("email", admin).param("password", PASSWORD)).andReturn().getResponse()
        .getStatus()).isEqualTo(403);

    /* An account without the flag, an unknown email and a wrong password look alike. */
    assertThat(signIn(punter, PASSWORD)).isEqualTo("/login?error");
    assertThat(signIn(email(), PASSWORD)).isEqualTo("/login?error");
    assertThat(signIn(admin, "not the password at all")).isEqualTo("/login?error");

    /* Success always lands on the overview, with a fresh session id. */
    MockHttpSession session = new MockHttpSession();
    String before = session.getId();
    MvcResult ok = mvc.perform(post("/login").session(session).param("email", admin.toUpperCase()).param("password", PASSWORD)
        .param("continue", "https://elsewhere.example").with(csrf())).andReturn();
    assertThat(ok.getResponse().getRedirectedUrl()).isEqualTo("/");
    MockHttpSession signedIn = (MockHttpSession) ok.getRequest().getSession(false);
    assertThat(signedIn.getId()).isNotEqualTo(before);
    var page = mvc.perform(get("/").session(signedIn)).andReturn().getResponse();
    assertThat(page.getStatus()).isEqualTo(200);
    assertThat(page.getContentAsString()).contains("Football data", "Run the feed now");

    /* Taking the flag away ends access on the next request. */
    roles.set(admin, false);
    assertThat(mvc.perform(get("/").session(signedIn)).andReturn().getResponse().getStatus()).isEqualTo(403);
    roles.set(admin, true);
    assertThat(mvc.perform(get("/").session(signedIn)).andReturn().getResponse().getStatus()).isEqualTo(200);
    assertThat(roles.set(email(), true)).isFalse();
  }

  @Test
  void fiveFailuresLockTheEmailEvenForTheRightPassword() throws Exception {
    String admin = email();
    account(admin, true);
    for (int i = 0; i < 4; i++) assertThat(signIn(admin, "wrong password " + i)).isEqualTo("/login?error");
    assertThat(signIn(admin, "wrong password 5")).isEqualTo("/login?locked");
    assertThat(signIn(admin, PASSWORD)).isEqualTo("/login?locked");
    /* Unknown emails lock the same way. */
    String nobody = email();
    for (int i = 0; i < 4; i++) signIn(nobody, "wrong password " + i);
    assertThat(signIn(nobody, "wrong password 5")).isEqualTo("/login?locked");
  }

  @Test
  void uploadedSeasonFilesLoadAsOneJob() throws Exception {
    long version = count("SELECT coalesce(max(version), 0) FROM data_version");
    var good = new MockMultipartFile("files", "C:\\Users\\someone\\EnglandPL-2022-2023.csv", "text/csv", """
        Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,AvgH,AvgD,AvgA
        E0,06/08/2022,15:00,Northfield,Harbour City,2,0,2.10,3.40,3.60
        E0,13/08/2022,15:00,Harbour City,Northfield,0,1,2.60,3.20,2.80
        """.getBytes(UTF_8));
    var badName = new MockMultipartFile("files", "../../etc/passwd", "text/csv", "Div\n".getBytes(UTF_8));

    MvcResult r = mvc.perform(multipart("/load").file(good).file(badName).with(admin()).with(csrf())).andReturn();

    Job job = job(r);
    assertThat(job.kind()).isEqualTo(Job.Kind.LOAD);
    assertThat(job.startedBy()).isEqualTo(Job.StartedBy.USER);
    assertThat(job.outcome()).isEqualTo(Job.Outcome.PARTIAL);
    assertThat(job.summary()).isEqualTo("2 files: 1 loaded, 1 failed");
    assertThat(job.details()).anySatisfy(l -> assertThat(l).startsWith("LOADED EnglandPL-2022-2023.csv"))
        .anySatisfy(l -> assertThat(l).startsWith("FAILED passwd: the file name must look like"));
    assertThat(count("SELECT count(*) FROM fixture f JOIN season s ON s.id = f.season_id WHERE s.label = '2022/23'"))
        .isEqualTo(2);
    assertThat(DataVersion.current(jdbc)).isEqualTo(version + 1);

    var page = mvc.perform(get("/jobs/" + job.id()).with(admin())).andReturn().getResponse().getContentAsString();
    assertThat(page).contains("Partly failed", "LOADED EnglandPL-2022-2023.csv");
    assertThat(mvc.perform(get("/").with(admin())).andReturn().getResponse().getContentAsString())
        .contains("Premier League", "2022/23", "Season files");

    /* Without the CSRF token nothing is loaded. */
    assertThat(mvc.perform(multipart("/load").file(good).with(admin())).andReturn().getResponse().getStatus()).isEqualTo(403);
    assertThat(mvc.perform(multipart("/load").with(admin()).with(csrf())).andReturn().getFlashMap().get("problem"))
        .isEqualTo("Choose at least one season file.");
  }

  @Test
  void clearingSyntheticDataNeedsTheBoxTicked() throws Exception {
    jdbc.sql("INSERT INTO dataset (code, name, synthetic) VALUES ('synthetic-pages', 'Synthetic', true)").update();
    MvcResult refused = mvc.perform(post("/purge").with(admin()).with(csrf())).andReturn();
    assertThat(refused.getFlashMap().get("problem")).asString().contains("Tick the box");
    assertThat(count("SELECT count(*) FROM dataset WHERE synthetic")).isEqualTo(1);

    Job job = job(mvc.perform(post("/purge").param("confirm", "yes").with(admin()).with(csrf())).andReturn());
    assertThat(job.outcome()).isEqualTo(Job.Outcome.OK);
    assertThat(job.summary()).isEqualTo("Cleared 1 synthetic dataset holding 0 fixtures");
    assertThat(count("SELECT count(*) FROM dataset WHERE synthetic")).isZero();
  }

  @Test
  void theFeedRunsFromThePageInTheBackground() throws Exception {
    Job started = job(mvc.perform(post("/feed/run").with(admin()).with(csrf())).andReturn());
    assertThat(started.kind()).isEqualTo(Job.Kind.FEED);

    Instant deadline = Instant.now().plus(Duration.ofSeconds(20));
    Job done = started;
    while (done.outcome() == Job.Outcome.RUNNING && Instant.now().isBefore(deadline)) {
      Thread.sleep(100);
      done = jobs.byId(started.id()).orElseThrow();
    }
    assertThat(done.outcome()).as(done.details().toString()).isEqualTo(Job.Outcome.OK);
    assertThat(done.summary()).isEqualTo("2030/31 from test-pages: 1 loaded, 0 with nothing yet, 0 failed");
    assertThat(done.finishedAt()).isNotNull();
    assertThat(count("SELECT count(*) FROM fixture f JOIN season s ON s.id = f.season_id WHERE s.label = '2030/31'"))
        .isEqualTo(2);
  }

  @Test
  void aJobFromThePagesIsRefusedWhileAnotherRuns() throws Exception {
    CountDownLatch release = new CountDownLatch(1);
    OptionalLong running = jobs.startIfIdle(Job.Kind.FEED, Job.StartedBy.SCHEDULE, null, () -> {
      try {
        release.await(20, TimeUnit.SECONDS);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
      return new Job.Result(Job.Outcome.OK, "held", List.of());
    });
    try {
      assertThat(running).isPresent();
      assertThat(jobs.busy()).isTrue();
      MvcResult refused = mvc.perform(post("/purge").param("confirm", "yes").with(admin()).with(csrf())).andReturn();
      assertThat(refused.getFlashMap().get("problem")).asString().startsWith("Another job is running");
      assertThat(mvc.perform(get("/").with(admin())).andReturn().getResponse().getContentAsString())
          .contains("A job is running.");
    } finally {
      release.countDown();
    }
    Instant deadline = Instant.now().plus(Duration.ofSeconds(10));
    while (jobs.busy() && Instant.now().isBefore(deadline)) Thread.sleep(50);
    assertThat(jobs.byId(running.getAsLong()).orElseThrow().outcome()).isEqualTo(Job.Outcome.OK);
  }

  @Test
  void jobsLeftRunningByAStoppedAppAreMarkedFailed() {
    long id = jdbc.sql("""
        INSERT INTO admin_job (kind, started_by, started_at, outcome) VALUES ('FEED', 'SCHEDULE', now(), 'RUNNING')
        RETURNING id""").query(Long.class).single();
    assertThat(jobs.closeAbandoned()).isPositive();
    Job job = jobs.byId(id).orElseThrow();
    assertThat(job.outcome()).isEqualTo(Job.Outcome.FAILED);
    assertThat(job.summary()).startsWith("Stopped before it finished");
  }
}
