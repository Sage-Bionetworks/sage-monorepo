FROM mirror.gcr.io/redocly/redoc:v2.1.5@sha256:a3ab896ebd6803f320a13e73aa47809256520ea2899ab4aa6fa6f6ff460b597b

HEALTHCHECK --interval=2s --timeout=3s --retries=5 --start-period=2s \
  CMD ["curl", "--fail", "--silent", "localhost:8010"]

COPY build/redoc-static.html /usr/share/nginx/html/index.html
COPY favicon.ico /usr/share/nginx/html/

EXPOSE 8010