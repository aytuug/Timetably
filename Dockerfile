FROM maven:3-eclipse-temurin-25 AS build
WORKDIR /src
COPY pom.xml .
COPY engine engine
COPY api api
RUN mvn -q -DskipTests package

FROM eclipse-temurin:25-jre
COPY --from=build /src/api/target/ttexecuter-api-*.jar /app.jar
USER nobody
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app.jar"]
