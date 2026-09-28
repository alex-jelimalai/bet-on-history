package com.betonhistory.engine;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The Java engine against numbers the mockup's JavaScript engine computed on
 * the same data (tools/export-mock-data.js writes mock-reference.json). Only
 * values that do not depend on the order of same-day games are compared; see
 * the exporter for why.
 */
class ReferenceParityTest {

  private static final JsonNode REF = read();
  private final FixtureBook book = SeedBook.get();

  private static JsonNode read() {
    try (InputStream in = ReferenceParityTest.class.getResourceAsStream("/mock-reference.json")) {
      return JsonMapper.builder().build().readTree(in);
    } catch (java.io.IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }

  @Test
  void preMatchFeaturesMatchTheMockup() {
    int compared = 0, positions = 0;
    for (JsonNode r : REF.get("features")) {
      long id = r.get("fixtureId").asLong();
      Fixture f = book.fixture(id);
      FixtureBook.Pre pre = book.pre(id);
      String at = "fixture " + id + " " + f.roundLabel() + " " + f.home().name() + " v " + f.away().name();
      assertThat(pre.home().played()).as(at).isEqualTo(r.get("homePlayed").asInt());
      assertThat(pre.away().played()).as(at).isEqualTo(r.get("awayPlayed").asInt());
      assertThat(pre.home().ppg()).as(at).isEqualTo(r.get("homePpg").asDouble());
      assertThat(pre.away().ppg()).as(at).isEqualTo(r.get("awayPpg").asDouble());
      assertThat(pre.home().formPoints()).as(at).isEqualTo(r.get("homeFormPts").asInt());
      assertThat(pre.away().formPoints()).as(at).isEqualTo(r.get("awayFormPts").asInt());
      assertThat(pre.home().restDays()).as(at).isEqualTo(r.get("homeRest").asInt());
      assertThat(pre.away().restDays()).as(at).isEqualTo(r.get("awayRest").asInt());
      assertThat(pre.homeFirstMeeting()).as(at).isEqualTo(r.get("homeFirstMeeting").asString());
      assertThat(ids(book.lastN(f.home().code(), f.kickoff(), 5))).as(at).isEqualTo(longs(r.get("homeLastFive")));
      assertThat(ids(book.lastN(f.away().code(), f.kickoff(), 5))).as(at).isEqualTo(longs(r.get("awayLastFive")));
      if (r.get("positionComparable").asBoolean()) {
        assertThat(pre.home().position()).as(at + " home position").isEqualTo(intOrNull(r.get("homePos")));
        assertThat(pre.away().position()).as(at + " away position").isEqualTo(intOrNull(r.get("awayPos")));
        positions++;
      }
      compared++;
    }
    assertThat(compared).isGreaterThan(200);
    assertThat(positions).isGreaterThan(20);
  }

  @Test
  void backtestsMatchTheMockup() {
    List<Pattern> patterns = new ArrayList<>();
    int k = 0;
    for (JsonNode p : REF.get("presets")) {
      patterns.add(new Pattern("p" + k++, true, p.get("n").asInt(), p.get("trigger").asString(), p.get("venue").asString(),
          p.get("bet").asString(), 10));
    }
    for (JsonNode ref : REF.get("backtests")) {
      Scope scope = new Scope(strings(ref.get("competitions")), ref.get("season").asString(), strings(ref.get("teams")));
      List<PlacedBet> bets = Backtester.run(book, scope, patterns);
      Summary s = Summary.ofBets(bets, 1000);
      String at = scope.toString();
      assertThat(s.n()).as(at).isEqualTo(ref.get("n").asInt());
      assertThat(s.won()).as(at).isEqualTo(ref.get("won").asInt());
      assertThat(s.profit()).as(at).isEqualTo(ref.get("profit").asDouble());
      assertThat(s.staked()).as(at).isEqualTo(ref.get("staked").asDouble());
      assertThat(Math.round(s.t() * 10000) / 10000.0).as(at).isEqualTo(ref.get("t").asDouble());
      Set<String> expected = new HashSet<>(), actual = new HashSet<>();
      for (JsonNode b : ref.get("bets")) {
        expected.add(b.get(0).asLong() + "|" + b.get(1).asString() + "|" + b.get(2).asInt() + "|" + b.get(3).asString()
            + "|" + b.get(4).asDouble() + "|" + b.get(5).asDouble());
      }
      for (PlacedBet b : bets) {
        actual.add(b.fixture().id() + "|" + b.team().code() + "|" + b.pattern() + "|" + b.settlement().market().id()
            + "|" + b.odds() + "|" + b.pl());
      }
      assertThat(actual).as(at).isEqualTo(expected);
    }
  }

  private static List<Long> ids(List<Outcome> list) { return list.stream().map(o -> o.fixture().id()).toList(); }

  private static List<Long> longs(JsonNode arr) {
    List<Long> out = new ArrayList<>();
    arr.forEach(n -> out.add(n.asLong()));
    return out;
  }

  private static List<String> strings(JsonNode arr) {
    List<String> out = new ArrayList<>();
    arr.forEach(n -> out.add(n.asString()));
    return out;
  }

  private static Integer intOrNull(JsonNode n) { return n == null || n.isNull() ? null : n.asInt(); }
}
