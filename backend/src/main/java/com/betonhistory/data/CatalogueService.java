package com.betonhistory.data;

import com.betonhistory.config.BohProperties;
import com.betonhistory.engine.FixtureBook;
import com.betonhistory.engine.LiveSeason;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Holds the active dataset in memory as one immutable snapshot. The engine
 * works on whole seasons at a time (form crosses competitions, tables need
 * every earlier game), so the fixtures are loaded once and indexed rather than
 * queried per request.
 *
 * The admin app writes the data from another process, so each instance checks
 * the data version every boh.data.check-interval and reloads when it has moved
 * on. Requests keep the old snapshot until the new one is built. A snapshot
 * records the version read before its load began, so a change committed
 * during the load is seen on the next check, never lost.
 *
 * A synthetic live calendar is anchored to today, so it is rebuilt when the
 * UTC date moves on.
 */
@Service
@EnableScheduling
public class CatalogueService {

  private static final Logger log = LoggerFactory.getLogger(CatalogueService.class);

  private record Snapshot(Catalogue catalogue, LocalDate day, long version) {}

  private final CatalogueRepository repo;
  private final BohProperties props;
  private final Clock clock;
  private volatile Snapshot snapshot;

  public CatalogueService(CatalogueRepository repo, BohProperties props, Clock clock) {
    this.repo = repo;
    this.props = props;
    this.clock = clock;
  }

  public Catalogue current() {
    Snapshot s = snapshot;
    LocalDate today = LocalDate.now(clock.withZone(ZoneOffset.UTC));
    if (s == null) return load(today).catalogue();
    Catalogue c = s.catalogue();
    if (c.dataset() != null && c.dataset().synthetic() && !today.equals(s.day()) && !c.isEmpty()) {
      Catalogue moved = new Catalogue(c.dataset(), c.competitions(), c.book(), LiveSeason.replay(c.book(), clock.instant()));
      snapshot = new Snapshot(moved, today, s.version());
      return moved;
    }
    return c;
  }

  /** Reloads the snapshot if the data changed since it was loaded. */
  @Scheduled(fixedDelayString = "${boh.data.check-interval}", initialDelayString = "${boh.data.check-interval}")
  public void checkForChanges() {
    Snapshot s = snapshot;
    if (s == null) return;
    long version = repo.dataVersion();
    if (version == s.version()) return;
    log.info("Data version moved from {} to {}, reloading", s.version(), version);
    synchronized (this) {
      snapshot = build(LocalDate.now(clock.withZone(ZoneOffset.UTC)));
    }
  }

  private synchronized Snapshot load(LocalDate today) {
    if (snapshot == null) snapshot = build(today);
    return snapshot;
  }

  private Snapshot build(LocalDate today) {
    long started = System.nanoTime();
    long version = repo.dataVersion();
    Catalogue c = repo.activeDataset(props.data().activeDataset()).map(ds -> {
      FixtureBook book = repo.book(ds.id(), props.data().oddsSource());
      LiveSeason live = book.all().isEmpty() ? null
          : ds.synthetic() ? LiveSeason.replay(book, clock.instant()) : LiveSeason.real(book);
      return new Catalogue(ds, repo.competitions(ds.id()), book, live);
    }).orElseGet(Catalogue::empty);
    log.info("Loaded dataset {} with {} fixtures in {} ms",
        c.dataset() == null ? "(none)" : c.dataset().code(), c.book().all().size(),
        (System.nanoTime() - started) / 1_000_000);
    return new Snapshot(c, today, version);
  }
}
