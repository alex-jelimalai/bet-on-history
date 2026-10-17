# syntax=docker/dockerfile:1
# The web app's image. Maven builds the jar first; this only packages it:
#
#   ./mvnw -DskipTests package
#   docker build --platform linux/arm64 -t boh-backend backend
#
# Production runs it on an arm64 host (see docs/deployment.md), but the base
# image is multi-arch, so the same file builds natively on any machine.
ARG JRE=eclipse-temurin:21-jre-noble

# Split the jar into layers, so a deploy that changes only our code pushes
# and pulls the application layer and reuses the dependencies.
FROM --platform=$BUILDPLATFORM ${JRE} AS extract
WORKDIR /build
COPY target/boh-backend-*.jar app.jar
RUN java -Djarmode=tools -jar app.jar extract --layers --destination out --application-filename app.jar

FROM ${JRE}
# Nothing runs as root. The uid is fixed so a bind mount can be chowned to it.
RUN useradd --system --uid 10001 --user-group --no-create-home --shell /usr/sbin/nologin boh
WORKDIR /app
COPY --from=extract /build/out/dependencies/ ./
COPY --from=extract /build/out/spring-boot-loader/ ./
COPY --from=extract /build/out/snapshot-dependencies/ ./
COPY --from=extract /build/out/application/ ./
USER boh

# Memory is set here rather than left to the JVM's share of the container,
# because the production host has 2 GB for everything: this app, the admin
# app, cloudflared, Docker and the OS. The heap holds the catalogue (every
# fixture of the active dataset with its features); 640 MB covers the real
# data by a wide margin. With metaspace, code cache and thread stacks the
# process stays under the 1 GB container limit in deploy/compose.prod.yml.
# Raise both together if the catalogue grows. An OutOfMemoryError ends the
# process so the restart policy brings up a clean one instead of a hung one.
# No perf-data file under /tmp: it only serves jstat and jps, and a one-off
# container sharing the volume (deploy/admin-role.sh) would fight over it.
ENV JAVA_TOOL_OPTIONS="-Xmx640m -XX:+ExitOnOutOfMemoryError -XX:-UsePerfData"

# Every setting comes from the environment (README, "Configuration").
# BOH_DB_URL, BOH_DB_PASSWORD and the billing values are required in
# production and are injected by deploy/deploy.sh, never baked in.
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
