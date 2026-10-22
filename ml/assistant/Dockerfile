FROM python:3.12.14-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY assistant_service /app/assistant_service
COPY docs /app/docs
USER 10001:10001
EXPOSE 8003
HEALTHCHECK --interval=30s --timeout=3s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8003/health', timeout=2)"]
CMD ["python", "-m", "assistant_service.server", "--host", "0.0.0.0"]
