package com.betonhistory.admin.load;

import com.betonhistory.admin.jobs.Job;
import com.betonhistory.data.load.LoadException;
import com.betonhistory.data.load.SeasonLoader;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * Loads season files one by one, each in its own transaction, from the
 * command line or from an upload on the admin pages. One file failing does
 * not undo the others. Logs and reports one LOADED or FAILED line per file.
 */
@Service
public class SeasonFileLoads {

  private static final Logger log = LoggerFactory.getLogger(SeasonFileLoads.class);

  /** One file to load: its name for the report, and how to load it. */
  public record Item(String name, Function<SeasonLoader, SeasonLoader.Result> load) {
    public static Item path(Path file) {
      return new Item(String.valueOf(file.getFileName()), loader -> loader.load(file));
    }

    public static Item upload(String name, byte[] bytes) {
      return new Item(name, loader -> loader.load(name, bytes));
    }
  }

  private final SeasonLoader loader;

  public SeasonFileLoads(SeasonLoader loader) { this.loader = loader; }

  public Job.Result load(List<Item> items) {
    List<String> lines = new ArrayList<>();
    int loaded = 0;
    for (Item item : items) {
      try {
        String line = "LOADED " + item.load().apply(loader).describe();
        log.info(line);
        lines.add(line);
        loaded++;
      } catch (LoadException e) {
        String line = "FAILED " + e.getMessage();
        log.error(line);
        lines.add(line);
        for (String p : e.problems()) {
          log.error("FAILED   {}", p);
          lines.add("  " + p);
        }
      } catch (RuntimeException e) {
        String line = "FAILED " + item.name() + ": " + e;
        log.error(line);
        lines.add(line);
      }
    }
    int failed = items.size() - loaded;
    String summary = items.size() + (items.size() == 1 ? " file: " : " files: ") + loaded + " loaded, " + failed + " failed";
    return new Job.Result(Job.Result.of(loaded, failed), summary, lines);
  }
}
