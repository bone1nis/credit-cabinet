# syntax=docker/dockerfile:1
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
# Сначала только проекты: слой с restore кэшируется, пока не меняются зависимости.
COPY CreditCabinet.slnx ./
COPY src/CreditCabinet.Domain/CreditCabinet.Domain.csproj src/CreditCabinet.Domain/
COPY src/CreditCabinet.Api/CreditCabinet.Api.csproj src/CreditCabinet.Api/
COPY tests/CreditCabinet.Tests/CreditCabinet.Tests.csproj tests/CreditCabinet.Tests/
RUN dotnet restore
COPY . .
RUN dotnet publish src/CreditCabinet.Api -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
# Файлы клиентов лежат в томе /data; непривилегированный пользователь должен иметь право записи.
RUN mkdir -p /data/files && chown -R app /data
USER app
ENV ASPNETCORE_URLS=http://+:8080 \
    Storage__Path=/data/files
EXPOSE 8080
ENTRYPOINT ["dotnet", "CreditCabinet.Api.dll"]
