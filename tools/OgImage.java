import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.geom.Path2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;

/**
 * Draws the link-preview image, frontend/public/og.png (1200 by 630, the size
 * Open Graph and Twitter cards expect). Run from the repository root:
 *
 *   java tools/OgImage.java
 *
 * It needs nothing beyond the JDK, so the wording and colours live here rather
 * than in a design tool. The mark is the favicon's, the blue is the brand blue
 * from the stylesheet, and the copy matches the meta tags in index.html.
 */
public class OgImage {

  static final int W = 1200, H = 630;
  static final Color BLUE = new Color(0x0d366b);
  static final Color INK = new Color(0xffffff);
  static final Color SOFT = new Color(0xc9d7ea);

  public static void main(String[] args) throws Exception {
    System.setProperty("java.awt.headless", "true");
    BufferedImage img = new BufferedImage(W, H, BufferedImage.TYPE_INT_RGB);
    Graphics2D g = img.createGraphics();
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
    g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
    g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
    g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);

    g.setColor(BLUE);
    g.fillRect(0, 0, W, H);

    /* A faint pitch outline on the right: enough to say football, not a picture. */
    g.setColor(new Color(255, 255, 255, 22));
    g.setStroke(new BasicStroke(4f));
    g.draw(new RoundRectangle2D.Double(820, 90, 520, 450, 12, 12));
    g.drawLine(820, 315, 1340, 315);
    g.drawOval(1020, 255, 120, 120);
    g.drawRect(820, 200, 110, 230);

    mark(g, 96, 96, 112);

    g.setColor(INK);
    g.setFont(font(Font.BOLD, 104));
    g.drawString("PastPitch", 232, 196);

    g.setFont(font(Font.PLAIN, 44));
    g.drawString("Backtest a football betting idea", 96, 330);
    g.drawString("on past seasons before you trust it.", 96, 390);

    g.setColor(SOFT);
    g.setFont(font(Font.PLAIN, 32));
    g.drawString("No real money is involved. PastPitch takes no bets.", 96, 480);
    g.drawString("pastpitch.com", 96, 560);

    g.dispose();
    File out = new File("frontend/public/og.png");
    ImageIO.write(img, "png", out);
    System.out.println("wrote " + out + " (" + out.length() + " bytes)");
  }

  /* A sans-serif the JDK can always find, so the image renders the same on any machine. */
  static Font font(int style, int size) {
    return new Font(Font.SANS_SERIF, style, size);
  }

  /* The favicon: a rounded square with the arrow-and-pentagon mark, scaled from its 24-unit box. */
  static void mark(Graphics2D g, int x, int y, int size) {
    AffineTransform old = g.getTransform();
    g.translate(x, y);
    double s = size / 24.0;
    g.scale(s, s);
    g.setColor(INK);
    g.fill(new RoundRectangle2D.Double(0, 0, 24, 24, 11, 11));
    g.setColor(BLUE);
    g.translate(2.4, 2.4);
    g.scale(0.8, 0.8);
    g.setStroke(new BasicStroke(2.1f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
    Path2D arc = new Path2D.Double();
    arc.append(new java.awt.geom.Arc2D.Double(3.5, 3.5, 17, 17, 180, -344, java.awt.geom.Arc2D.OPEN), false);
    g.draw(arc);
    Path2D head = new Path2D.Double();
    head.moveTo(1.4, 9.7); head.lineTo(3.5, 12); head.lineTo(5.8, 9.9);
    g.draw(head);
    Path2D pent = new Path2D.Double();
    pent.moveTo(12, 8.2); pent.lineTo(15.61, 10.83); pent.lineTo(14.23, 15.07); pent.lineTo(9.77, 15.07); pent.lineTo(8.39, 10.83);
    pent.closePath();
    g.fill(pent);
    g.setTransform(old);
  }
}
