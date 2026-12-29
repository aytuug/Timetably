FROM node:26-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web .
RUN npm run build

FROM maven:3-eclipse-temurin-25 AS build
WORKDIR /src
COPY pom.xml .
COPY engine engine
COPY api api
# Spring Boot serves whatever is in here, so the interface and the API share one address.
COPY --from=web /web/dist api/src/main/resources/static
RUN mvn -q -DskipTests package

FROM eclipse-temurin:25-jre
COPY --from=build /src/api/target/ttexecuter-api-*.jar /app.jar
USER nobody
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app.jar"]
