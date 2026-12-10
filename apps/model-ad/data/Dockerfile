FROM ghcr.io/astral-sh/uv:0.5.14@sha256:f0786ad49e2e684c18d38697facb229f538a6f5e374c56f54125aabe7d14b3f7 AS uv

# First, bundle the dependencies into the task root.
FROM mirror.gcr.io/python:3.11.9-slim@sha256:8fb099199b9f2d70342674bd9dbccd3ed03a258f26bbd1d556822c6dfc60c317 AS builder

# Enable bytecode compilation, to improve cold-start performance.
ENV UV_COMPILE_BYTECODE=1

# Disable installer metadata, to create a deterministic layer.
ENV UV_NO_INSTALLER_METADATA=1

# Enable copy mode to support bind mount caching.
ENV UV_LINK_MODE=copy

# Copy uv binary
COPY --from=uv /uv /bin/uv

# Copy the shared data loader and this project's dependency files at their repo
# paths, so the project's relative path dependency on the loader resolves
WORKDIR /build
COPY libs/explorers/data-loader ./libs/explorers/data-loader
COPY apps/model-ad/data/pyproject.toml apps/model-ad/data/uv.lock ./apps/model-ad/data/
WORKDIR /build/apps/model-ad/data

# Generate requirements.txt and install dependencies
RUN uv export --frozen --no-emit-workspace --no-dev --no-editable -o requirements.txt && \
    uv pip install -r requirements.txt --target "/app"

FROM mirror.gcr.io/python:3.11.9-slim@sha256:8fb099199b9f2d70342674bd9dbccd3ed03a258f26bbd1d556822c6dfc60c317

ARG USER_NAME=app
ARG USER_UID=1000
ARG USER_GID=$USER_UID
ENV APP_DIR=/app \
    APP_USER_NAME=${USER_NAME}
ENV PYTHONPATH="${APP_DIR}"

RUN groupadd --gid "$USER_GID" "$USER_NAME" \
  && useradd --uid "$USER_UID" --gid "$USER_GID" -m "$USER_NAME" \
  # Install dependencies
  && apt-get update -qq -y && export DEBIAN_FRONTEND=noninteractive \
  && apt-get install --no-install-recommends -qq -y \
    ca-certificates \
    gosu \
    wget \
    gnupg \
  # Add MongoDB GPG key and repository (modern scoped trust approach)
  && wget -qO /tmp/mongodb-key.asc https://www.mongodb.org/static/pgp/server-8.0.asc \
  && gpg --dearmor -o /usr/share/keyrings/mongodb-server-8.0.gpg /tmp/mongodb-key.asc \
  && rm /tmp/mongodb-key.asc \
  && echo "deb [signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg] http://repo.mongodb.org/apt/debian bookworm/mongodb-org/8.0 main" > /etc/apt/sources.list.d/mongodb-org-8.0.list \
  && apt-get update -qq -y \
  # AWS supports MongoDB Database Tools up to 100.11.0 with DocumentDB
  && apt-get install --no-install-recommends -qq -y \
    mongodb-database-tools=100.11.0 \
  && apt-get -y clean \
  && apt-get -y autoremove \
  && rm -rf /var/lib/apt/lists/*

# Copy the runtime dependencies from the builder stage.
COPY --from=builder ${APP_DIR} ${APP_DIR}

# Copy the application code.
COPY apps/model-ad/data/src ${APP_DIR}/src
RUN chown -R ${APP_USER_NAME}:${APP_USER_NAME} ${APP_DIR}

WORKDIR /
COPY apps/model-ad/data/docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

ENTRYPOINT ["/docker-entrypoint.sh"]

CMD ["python", "src/main.py"]