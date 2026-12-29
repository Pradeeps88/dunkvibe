# DUNK VIBES API: built with Maven on JDK 25, run on a small JRE image. Render, Railway, Fly and others run this as is.
FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /src
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY src src
RUN mvn -q -B -DskipTests package

FROM eclipse-temurin:25-jre
WORKDIR /app
RUN useradd --system --uid 10001 app
COPY --from=build /src/target/dunkvibes-api.jar app.jar
USER app
ENV JAVA_OPTS="-XX:MaxRAMPercentage=75 -XX:+UseSerialGC"
EXPOSE 4100
CMD ["sh", "-c", "exec java $JAVA_OPTS -jar app.jar"]
