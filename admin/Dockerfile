# syntax=docker/dockerfile:1
# The admin app's image. Maven builds the jar first; this only packages it:
#
#   ./mvnw -DskipTests package
#   docker build --platform linux/arm64 -t boh-admin admin
#
# The same image serves the pages and runs the one-shot commands: arguments
# after the image name reach Spring, so
#   docker run --rm boh-admin --spring.main.web-application-type=none --boh.admin.grant=<email>
# sets the admin flag and exits (deploy/admin-role.sh wraps this).
ARG JRE=eclipse-temurin:21-jre-noble

FROM --platform=$BUILDPLATFORM ${JRE} AS extract
WORKDIR /build
COPY target/boh-admin-*.jar app.jar
RUN java -Djarmode=tools -jar app.jar extract --layers --destination out --application-filename app.jar

FROM ${JRE}
RUN useradd --system --uid 10001 --user-group --no-create-home --shell /usr/sbin/nologin boh
WORKDIR /app
COPY --from=extract /build/out/dependencies/ ./
COPY --from=extract /build/out/spring-boot-loader/ ./
COPY --from=extract /build/out/snapshot-dependencies/ ./
COPY --from=extract /build/out/application/ ./
USER boh

# See backend/Dockerfile for why the heap is fixed. The admin app holds no
# catalogue: its largest job parses one 20 MB season file at a time, so
# 320 MB is enough and the container limit is 512 MB.
# No perf-data file under /tmp: it only serves jstat and jps, and a one-off
# container sharing the volume (deploy/admin-role.sh) would fight over it.
ENV JAVA_TOOL_OPTIONS="-Xmx320m -XX:+ExitOnOutOfMemoryError -XX:-UsePerfData"

# The app's default is to listen on 127.0.0.1, which inside a container is the
# container's own loopback and reachable by nobody. Listening on every
# container interface is what lets the host publish the port, and the host
# side keeps the restriction: deploy/compose.prod.yml publishes it on
# 127.0.0.1:8081 only, and the server's security group opens no inbound port.
# Never publish this port on a public interface.
ENV BOH_ADMIN_ADDRESS=0.0.0.0
EXPOSE 8081
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
